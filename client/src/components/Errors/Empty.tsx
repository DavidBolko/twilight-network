export function Empty({
  message = "Nothing here right now. Check back after dusk.",
}: {
  message?: string;
}) {
  return (
    <div className="center-box py-8">
      <div className="mascot-frame" aria-hidden="true">
        <img src="/empty.png" alt="" className="mascot-frame__img" />
      </div>
      <p className="state-box__text">{message}</p>
    </div>
  );
}
