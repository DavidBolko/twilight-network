export function NothingFound({ message }: { message: string }) {
  return (
    <div className="center-box py-8">
      <div className="mascot-frame" aria-hidden="true">
        <img src="/sad.png" alt="" className="mascot-frame__img" />
      </div>
      <p className="state-box__text">{message}</p>
    </div>
  );
}
