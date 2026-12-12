import type { Product } from "../../hooks/useProducts";
import { BY_PRODUCTS, BY_REVIEWS, type ByProduct } from "./beyoursData";

const toProduct = (item: ByProduct): Product =>
  ({
    id: item.slug,
    slug: item.slug,
    name: item.name,
    nameAr: item.nameAr,
    description: item.description,
    descriptionAr: item.descriptionAr,
    price: item.price,
    comparePrice: item.comparePrice,
    stock: 14,
    images: item.images,
    mainImage: item.images[0],
    categoryId: item.collection,
    category: { id: item.collection, name: item.collection },
    vendor: item.vendor,
    rating: item.rating,
    reviewCount: item.reviewCount,
    productVariants: [],
    variants: [],
  }) as unknown as Product;

export const BEYOURS_PREVIEW_PRODUCTS: Product[] = BY_PRODUCTS.map(toProduct);

export const BEYOURS_PREVIEW_REVIEWS = BY_REVIEWS;
