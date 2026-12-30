// No imports on purpose, so the tests can load this file directly.

/**
 * The picture of example motifs on /custom, in the sizes it is served in.
 * The hash in a name is that of the largest file: a new picture gets new names.
 */
const sizes = (shape: string, hash: string, widths: number[]) =>
  widths.map((width) => ({
    width,
    url: `/custom/examples-${shape}-${hash}-${width}.webp`,
  }));

export const examples = {
  wide: {
    width: 2400,
    height: 1200,
    sources: sizes("wide", "1ed1a10e", [800, 1200, 1800, 2400]),
  },
  tall: {
    width: 1200,
    height: 1500,
    sources: sizes("tall", "7ade12b5", [600, 900, 1200]),
  },
};
