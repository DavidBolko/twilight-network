using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.Processing;

namespace server.Services;

public class ImageService
{
    private const int MaxSizeMb = 8;
    private const int MaxDimension = 4096;
    private const long MaxPixels = 16_777_216; // 16 MP

    private static readonly SemaphoreSlim DecodeSemaphore =
        new(Math.Clamp(Environment.ProcessorCount, 2, 4));

    private static readonly Regex SafeSubfolderRegex = new("^[a-zA-Z0-9_-]+$", RegexOptions.Compiled);

    private static readonly HashSet<string> AllowedContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif"
    };

    private static readonly HashSet<string> AllowedFormatNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "JPEG",
        "PNG",
        "WEBP",
        "GIF"
    };

    private readonly IWebHostEnvironment _env;

    public ImageService(IWebHostEnvironment env)
    {
        _env = env;
    }

    private string GetUploadsRoot()
    {
        var webRootPath = string.IsNullOrWhiteSpace(_env.WebRootPath)
            ? Path.Combine(_env.ContentRootPath, "wwwroot")
            : _env.WebRootPath;

        return Path.GetFullPath(Path.Combine(webRootPath, "uploads"));
    }

    private string GetUploadFolder(string subfolder, bool ensureCreated)
    {
        if (string.IsNullOrWhiteSpace(subfolder) || !SafeSubfolderRegex.IsMatch(subfolder))
            throw new InvalidOperationException("Invalid upload subfolder.");

        var uploadsRoot = GetUploadsRoot();
        var folder = Path.GetFullPath(Path.Combine(uploadsRoot, subfolder));

        if (!folder.StartsWith(uploadsRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Invalid upload path.");

        if (ensureCreated)
            Directory.CreateDirectory(folder);

        return folder;
    }

    public async Task<string> SaveImageAsync(IFormFile file, string subfolder)
    {
        if (file.Length == 0)
            throw new InvalidOperationException("Uploaded image is empty.");

        if (!AllowedContentTypes.Contains(file.ContentType))
            throw new InvalidOperationException("Only JPEG, PNG, WebP, and GIF images are allowed.");

        if (file.Length > MaxSizeMb * 1024 * 1024)
            throw new InvalidOperationException($"Maximum image size is {MaxSizeMb} MB.");

        var folder = GetUploadFolder(subfolder, ensureCreated: true);
        var fileName = $"{Guid.NewGuid():N}.webp";
        var filePath = Path.GetFullPath(Path.Combine(folder, fileName));

        var uploadsRoot = GetUploadsRoot();
        if (!filePath.StartsWith(uploadsRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Invalid upload path.");

        await using var inputStream = file.OpenReadStream();
        await using var buffer = new MemoryStream();
        await inputStream.CopyToAsync(buffer);
        buffer.Position = 0;

        await DecodeSemaphore.WaitAsync();
        try
        {
            ImageInfo? info;
            try
            {
                info = await Image.IdentifyAsync(buffer);
            }
            catch
            {
                throw new InvalidOperationException("Invalid image file.");
            }

            if (info == null)
                throw new InvalidOperationException("Invalid image file.");

            var formatName = info.Metadata.DecodedImageFormat?.Name;
            if (string.IsNullOrEmpty(formatName) || !AllowedFormatNames.Contains(formatName))
                throw new InvalidOperationException("Only JPEG, PNG, WebP, and GIF images are allowed.");

            if (info.Width <= 0 || info.Height <= 0 ||
                info.Width > MaxDimension || info.Height > MaxDimension ||
                (long)info.Width * info.Height > MaxPixels)
            {
                throw new InvalidOperationException("Image dimensions exceed allowed limits.");
            }

            buffer.Position = 0;
            using var image = await Image.LoadAsync(buffer);
            if (image.Frames.Count > 1)
                throw new InvalidOperationException("Animated images are not supported.");

            image.Mutate(x => x.AutoOrient());

            image.Metadata.ExifProfile = null;
            image.Metadata.IptcProfile = null;
            image.Metadata.XmpProfile = null;

            try
            {
                await image.SaveAsync(filePath, new WebpEncoder { Quality = 80 });
            }
            catch
            {
                if (File.Exists(filePath))
                    File.Delete(filePath);
                throw;
            }
        }
        finally
        {
            DecodeSemaphore.Release();
        }

        return $"/uploads/{subfolder}/{fileName}";
    }

    public void DeleteImage(string imageUrl)
    {
        if (string.IsNullOrWhiteSpace(imageUrl)) return;

        var clean = imageUrl.TrimStart('/');
        var parts = clean.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length != 3 || !string.Equals(parts[0], "uploads", StringComparison.OrdinalIgnoreCase))
            return;

        var subfolder = parts[1];
        var fileName = parts[2];

        if (string.IsNullOrWhiteSpace(fileName) ||
            fileName.Contains("..") || fileName.Contains('/') || fileName.Contains('\\'))
            return;

        if (!SafeSubfolderRegex.IsMatch(subfolder))
            return;

        var uploadsRoot = GetUploadsRoot();
        var filePath = Path.GetFullPath(Path.Combine(uploadsRoot, subfolder, fileName));

        if (!filePath.StartsWith(uploadsRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            return;

        if (File.Exists(filePath))
            File.Delete(filePath);
    }

    public void ValidateImages(IList<IFormFile> images, int maxCount = 10, int maxSizeMb = MaxSizeMb)
    {
        if (images.Count > maxCount)
            throw new InvalidOperationException($"Maximum number of images is {maxCount}.");

        foreach (var image in images)
        {
            if (image.Length == 0)
                throw new InvalidOperationException("One of the uploaded images is empty.");

            if (!AllowedContentTypes.Contains(image.ContentType))
                throw new InvalidOperationException("Only JPEG, PNG, WebP, and GIF images are allowed.");

            if (image.Length > maxSizeMb * 1024 * 1024)
                throw new InvalidOperationException($"Maximum image size is {maxSizeMb} MB.");
        }
    }
}
