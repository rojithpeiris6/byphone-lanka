import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { SlidersHorizontal, X, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard } from "@/components/ProductCard";
import { z } from "zod";
import { ShopFilters } from "@/components/shop/ShopFilters";

const PAGE_SIZE = 12;
const pagerEdgeClass =
  "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-accent transition-colors";

type ShopSearch = {
  page: number;
  brand?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
};

type CategoryRow = { id: string; name: string; slug: string; parent_id: string | null };
type BrandRow = { id: string; name: string; slug: string };

const SORT_MAP: Record<string, { column: string; ascending: boolean }> = {
  "price-asc": { column: "price", ascending: true },
  "price-desc": { column: "price", ascending: false },
  "rating": { column: "created_at", ascending: false },
  "featured": { column: "created_at", ascending: false },
};

// Params arrive as a slug (nav, sitemap: "smartphones", "apple") or a name (filters, home tiles).
function findBySlugOrName<T extends { name: string; slug: string | null }>(rows: T[], value?: string) {
  const key = value?.trim().toLowerCase();
  if (!key) return undefined;
  return rows.find((r) => r.slug?.toLowerCase() === key || r.name.toLowerCase() === key);
}

// Everything the shop page needs, fetched in one place so it runs during SSR
// (crawlers get the product grid in the HTML) and on client-side navigation.
async function fetchShopData(search: ShopSearch) {
  const now = new Date().toISOString();
  const [catsRes, brandsRes, flashRes] = await Promise.all([
    supabase.from("categories").select("id, name, slug, parent_id").eq("status", "active").order("sort_order"),
    supabase.from("brands").select("id, name, slug").eq("status", "active").order("name"),
    (supabase as any)
      .from("flash_sales")
      .select("product_id")
      .eq("is_active", true)
      .lte("start_at", now)
      .gte("end_at", now),
  ]);
  if (catsRes.error) throw catsRes.error;
  if (brandsRes.error) throw brandsRes.error;

  const categories = (catsRes.data ?? []) as CategoryRow[];
  const brands = (brandsRes.data ?? []) as BrandRow[];
  const flashSaleIds: string[] = flashRes.data?.map((s: any) => s.product_id) ?? [];

  const category = findBySlugOrName(categories, search.category);
  const brand = findBySlugOrName(brands, search.brand);
  // A filter was requested but doesn't exist
  const unknownFilter = (!!search.category && !category) || (!!search.brand && !brand);

  let products: any[] = [];
  let totalCount = 0;
  let error: string | undefined;

  if (!unknownFilter) {
    const activeSort = SORT_MAP[search.sort || "featured"] || SORT_MAP["featured"];
    let query = supabase
      .from("products")
      .select(`
        *,
        brands(name),
        categories!products_category_id_fkey(name),
        product_images(url)
      `, { count: "exact" })
      .eq("status", "active");

    // EXCLUDE active flash sale items
    if (flashSaleIds.length > 0) {
      query = query.not("id", "in", `(${flashSaleIds.join(",")})`);
    }
    if (brand) {
      query = query.eq("brand_id", brand.id);
    }
    if (category) {
      // Include the category's sub-categories
      const ids = [category.id, ...categories.filter((c) => c.parent_id === category.id).map((c) => c.id)];
      query = query.in("category_id", ids);
    }
    if (search.minPrice !== undefined) {
      query = query.gte("price", search.minPrice);
    }
    if (search.maxPrice !== undefined) {
      query = query.lte("price", search.maxPrice);
    }

    query = query
      .range((search.page - 1) * PAGE_SIZE, search.page * PAGE_SIZE - 1)
      .order(activeSort.column, { ascending: activeSort.ascending });

    const { data, error: productsError, count } = await query;
    if (productsError) {
      error = productsError.message;
    } else {
      products = (data ?? []).map((p: any) => ({
        ...p,
        brand: p.brands?.name || "Unknown Brand",
        category: p.categories?.name || "General",
        image: p.product_images?.[0]?.url || "",
        oldPrice: p.discount_price ? p.price : undefined,
        price: p.discount_price || p.price,
      }));
      totalCount = count ?? 0;
    }
  }

  return {
    categories,
    brands,
    category: category ? { name: category.name, slug: category.slug || search.category! } : undefined,
    brand: brand ? { name: brand.name, slug: brand.slug || search.brand! } : undefined,
    unknownFilter,
    page: search.page,
    products,
    totalCount,
    error,
  };
}

export const Route = createFileRoute("/shop")({
  validateSearch: z.object({
    page: z.number().catch(1),
    brand: z.string().optional(),
    category: z.string().optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional(),
    sort: z.string().optional().catch("featured"),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => fetchShopData(deps),
  head: ({ loaderData }) => {
    const category = loaderData?.category;
    const brand = loaderData?.brand;
    const page = loaderData?.page ?? 1;

    const subject = brand && category
      ? `${brand.name} ${category.name}`
      : brand
        ? `${brand.name} Phones & Devices`
        : category?.name;

    const pageSuffix = page > 1 ? ` – Page ${page}` : "";
    const title = subject
      ? `${subject} Price in Sri Lanka${pageSuffix} | buyphone.lk`
      : `Shop Smartphones & Accessories${pageSuffix} | buyphone.lk`;
    const description = subject
      ? `Buy ${subject} in Sri Lanka at the best prices. Official warranty, island-wide delivery and easy instalments at buyphone.lk.`
      : "Browse all smartphones, tablets, smartwatches, earbuds and accessories. Filter by brand, price and more.";

    // Self-referencing absolute canonical: keep category/brand (and page > 1), drop sort/price filters
    const params = new URLSearchParams();
    if (category) params.set("category", category.slug);
    if (brand) params.set("brand", brand.slug);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    const canonical = `https://buyphone.lk/shop${qs ? `?${qs}` : ""}`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: canonical },
        ...(loaderData?.unknownFilter ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: ShopPage,
});

function ShopPage() {
  const { brand, category, minPrice, maxPrice, page, sort } = Route.useSearch();
  const navigate = Route.useNavigate();
  const loaderData = Route.useLoaderData();
  const heading = loaderData.brand && loaderData.category
    ? `${loaderData.brand.name} ${loaderData.category.name}`
    : loaderData.brand?.name ?? loaderData.category?.name;
  const [open, setOpen] = useState(false);

  // Products come from the route loader (SSR on first load, re-run on filter/page changes).
  // While a new filter/page is loading, show the skeleton instead of stale products.
  const loadingProducts = useRouterState({
    // Only during client-side navigation between shop URLs; never during SSR/hydration
    select: (s) =>
      s.status === "pending" &&
      s.location.pathname === "/shop" &&
      !!s.resolvedLocation &&
      s.resolvedLocation.href !== s.location.href,
  });
  const fetchError = loaderData.error ? { message: loaderData.error } : null;
  const dbCategories = loaderData.categories;
  const dbBrands = loaderData.brands.map((b) => b.name);
  const loadingBrands = false;
  const loadingCategories = false;
  const products = loaderData.products;
  const totalCount = loaderData.totalCount;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const handleFilterChange = (filters: { brand?: string; category?: string; minPrice?: number; maxPrice?: number }) => {
    navigate({
      search: (prev: any) => ({ 
        ...prev, 
        ...filters,
        page: 1 
      }),
    });
  };

  const handleSortChange = (newSort: string) => {
    navigate({
      search: (prev: any) => ({ ...prev, sort: newSort, page: 1 }),
    });
  };


  const FiltersUI = (
    <ShopFilters 
      brands={dbBrands ?? []} 
      categories={dbCategories ?? []} 
      activeBrand={loaderData.brand?.name ?? brand}
      activeCategory={loaderData.category?.name ?? category}
      minPrice={minPrice}
      maxPrice={maxPrice}
      onFilterChange={handleFilterChange}
    />
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <div className="flex items-end justify-between gap-3 mb-5">
        <div>
          <p className="text-xs text-muted-foreground">Home / Shop{heading ? ` / ${heading}` : ""}</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">{heading ?? "All Products"}</h1>
          <p className="text-sm text-muted-foreground">{totalCount} items</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setOpen(true)} className="lg:hidden inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold">
            <SlidersHorizontal className="size-4" /> Filters
          </button>
          <select 
            value={sort} 
            onChange={(e) => handleSortChange(e.target.value)} 
            className="rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
          </select>
        </div>
      </div>

      <div className="grid lg:grid-cols-[260px_1fr] gap-8">
        <aside className="hidden lg:block">
          {(loadingBrands || loadingCategories) ? (
            <div className="text-sm text-muted-foreground">Loading filters...</div>
          ) : FiltersUI}
        </aside>
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
            {loadingProducts ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-square rounded-2xl bg-muted animate-pulse" />
              ))
            ) : fetchError ? (
              <div className="col-span-full py-20 text-center">
                <p className="text-destructive font-semibold">Failed to load products.</p>
                <p className="text-sm text-muted-foreground mt-1">{fetchError.message}</p>
              </div>
            ) : products.length === 0 ? (
              <div className="col-span-full py-20 text-center">
                <p className="text-muted-foreground">No products found matching your filters.</p>
                <button 
                  onClick={() => handleFilterChange({ brand: undefined, category: undefined, minPrice: undefined, maxPrice: undefined })}
                  className="mt-4 text-primary font-bold text-sm hover:underline"
                >
                  Clear all filters
                </button>
              </div>
            ) : (
              products.map((p) => <ProductCard key={p.id} p={p} />)
            )}
          </div>

          {/* Pagination Controls */}
          {!loadingProducts && products.length > 0 && totalPages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-center gap-4 py-6">
              {/* Real <a href> links so crawlers can follow every page */}
              {page > 1 ? (
                <Link
                  to="/shop"
                  search={(prev: any) => ({ ...prev, page: page - 1 })}
                  rel="prev"
                  className={pagerEdgeClass}
                >
                  <ChevronLeft className="size-4" /> Previous
                </Link>
              ) : (
                <span aria-disabled="true" className={`${pagerEdgeClass} opacity-50 cursor-not-allowed`}>
                  <ChevronLeft className="size-4" /> Previous
                </span>
              )}

              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                  <Link
                    key={pNum}
                    to="/shop"
                    search={(prev: any) => ({ ...prev, page: pNum })}
                    aria-current={page === pNum ? "page" : undefined}
                    aria-label={`Page ${pNum}`}
                    className={`size-9 grid place-items-center rounded-lg text-sm font-bold transition-colors ${page === pNum ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                  >
                    {pNum}
                  </Link>
                ))}
              </div>

              {page < totalPages ? (
                <Link
                  to="/shop"
                  search={(prev: any) => ({ ...prev, page: page + 1 })}
                  rel="next"
                  className={pagerEdgeClass}
                >
                  Next <ChevronRight className="size-4" />
                </Link>
              ) : (
                <span aria-disabled="true" className={`${pagerEdgeClass} opacity-50 cursor-not-allowed`}>
                  Next <ChevronRight className="size-4" />
                </span>
              )}
            </nav>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40" onClick={() => setOpen(false)}>
          <div className="absolute right-0 top-0 bottom-0 w-80 max-w-[85%] bg-background p-5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-extrabold">Filters</h3>
              <button onClick={() => setOpen(false)} className="p-2 rounded-full hover:bg-muted"><X className="size-5" /></button>
            </div>
            {(loadingBrands || loadingCategories) ? (
              <div className="text-sm text-muted-foreground">Loading filters...</div>
            ) : FiltersUI}
          </div>
        </div>
      )}

      {/* JSON-LD ItemList Schema */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ItemList",
          "itemListElement": products.map((p, index) => ({
            "@type": "ListItem",
            "position": index + 1,
            "url": `https://buyphone.lk/product/${p.slug}`
          }))
        })
      }} />
    </main>
  );
}