const art = [
  "#   #   #####   #   #",
  "#   #   #   #   #   #",
  "#####   #   #   #####",
  "    #   #   #       #",
  "    #   #####       #",
].join("\n");

/** Decorative ASCII "404" with a blinking cursor line (see .notfound-* in shop.css). */
export function Ascii404() {
  return (
    <div className="notfound-art">
      <pre aria-hidden="true">{art}</pre>
      <p aria-hidden="true" className="notfound-prompt">
        {"> page not found"}
        <span className="notfound-cursor">█</span>
      </p>
    </div>
  );
}
