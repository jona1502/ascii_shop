/** Shapes import rows like the database loader returns them. */
export function asDbRows(imported, pick = () => true) {
  return imported.products.filter(pick).map((product) => ({
    slug: product.slug,
    name: product.name,
    description: product.description,
    status: product.status,
    price: product.price,
    currency: product.currency,
    groupName: product.groupName,
    variantLabel: product.variantLabel,
    sortOrder: product.sortOrder,
    featured: product.featured,
    category: { slug: product.category },
    primary: product.variantOf ? { slug: product.variantOf } : null,
    files: product.files.map((key, sortOrder) => ({ key, sortOrder })),
  }));
}

