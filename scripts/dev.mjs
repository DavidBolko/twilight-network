import { spawn } from "node:child_process";

const isWin = process.platform === "win32";
const watch = process.argv.includes("--watch");

const COLORS = {
  server: "\x1b[36m",
  client: "\x1b[35m",
  reset: "\x1b[0m",
};

const children = [];
let shuttingDown = false;

function prefixStream(stream, name, target) {
  let buffer = "";
  const tag = `${COLORS[name]}[${name}]${COLORS.reset} `;
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) target.write(`${tag}${line}\n`);
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) target.write(`${tag}${buffer}\n`);
  });
}

function killChild(child) {
  if (!child.pid || child.killed) return;
  if (isWin) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) killChild(child);
  setTimeout(() => process.exit(exitCode), 300).unref();
}

function start(name, command, args) {
  const child = spawn(command, args, {
    stdio: ["inherit", "pipe", "pipe"],
    shell: isWin,
    detached: !isWin,
  });

  children.push(child);
  prefixStream(child.stdout, name, process.stdout);
  prefixStream(child.stderr, name, process.stderr);

  child.on("error", (err) => {
    process.stderr.write(`${COLORS[name]}[${name}]${COLORS.reset} Failed to start: ${err.message}\n`);
    shutdown(1);
  });

  child.on("exit", (code) => {
    if (!shuttingDown && code !== 0 && code !== null) {
      process.stderr.write(`${COLORS[name]}[${name}]${COLORS.reset} Exited with code ${code}\n`);
      shutdown(code);
    }
  });

  return child;
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const serverArgs = watch
  ? ["watch", "--project", "server", "run"]
  : ["run", "--project", "server"];

start("server", "dotnet", serverArgs);
start("client", isWin ? "npm.cmd" : "npm", ["--prefix", "client", "run", "dev"]);
