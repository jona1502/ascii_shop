import { examples } from "./custom-examples-files";

const srcSet = (sources: { url: string; width: number }[]) =>
  sources.map(({ url, width }) => `${url} ${width}w`).join(", ");

/** What a custom wallpaper can look like, shown above the order form. */
export function CustomExamples() {
  const { wide, tall } = examples;
  return (
    // From 1024px the caption stands beside the picture. That keeps it low
    // enough to leave the start of the order form on the screen.
    <section
      aria-labelledby="custom-examples"
      className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start lg:gap-8"
    >
      <div className="space-y-1 lg:order-last">
        <h2 id="custom-examples" className="text-lg">
          What ASCII can look like
        </h2>
        <p className="text-sm text-ink-mute">
          Examples from our workshop. Yours is made from your description.
        </p>
      </div>
      <picture>
        <source
          media="(min-width: 700px)"
          srcSet={srcSet(wide.sources)}
          sizes="(min-width: 1280px) calc(80vw - 18rem), (min-width: 1024px) 736px, calc(100vw - 32px)"
          width={wide.width}
          height={wide.height}
        />
        <img
          src={tall.sources[0].url}
          srcSet={srcSet(tall.sources)}
          sizes="calc(100vw - 32px)"
          width={tall.width}
          height={tall.height}
          alt="Examples of ASCII art, among them a row of canal houses at dusk, hot air balloons, a fire-breathing dragon before a full moon, koi among water lilies, a library with a fireplace, rice terraces and a snowy cabin."
          className="h-auto w-full rounded-md"
        />
      </picture>
    </section>
  );
}
