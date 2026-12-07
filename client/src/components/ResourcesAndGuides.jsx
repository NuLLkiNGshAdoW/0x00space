import { useCallback, useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, PackageOpen, Search, X } from "lucide-react";
import { getResources, getResourceFilters, getSeeds, ApiError } from "../services/api.js";
import ResourceCard from "./ResourceCard.jsx";
import SeedCard from "./SeedCard.jsx";
import { cn } from "../lib/utils.js";
import { useDebouncedValue } from "../lib/useDebouncedValue.js";
import { useSearchParams } from "react-router-dom";

const GAME_FILTERS = [
  { key: "", label: "Все" },
  { key: "minecraft", label: "Minecraft" },
  { key: "coop", label: "Кооператив" },
  { key: "horror", label: "Хорроры" },
  { key: "other", label: "Другое" },
];

const VIEWS = [
  { key: "resources", label: "Материалы" },
  { key: "seeds", label: "Сиды миров" },
];
const VIEW_KEYS = new Set(VIEWS.map((view) => view.key));
const SORT_KEYS = new Set(["newest", "title"]);
const RESOURCE_TYPES = [
  { key: "texture_pack", label: "Текстур-паки" },
  { key: "shader", label: "Шейдеры" },
  { key: "mod", label: "Моды" },
  { key: "modpack", label: "Сборки" },
  { key: "guide", label: "Гайды" },
  { key: "other", label: "Другое" },
];
const RESOURCE_TYPE_KEYS = new Set(RESOURCE_TYPES.map(({ key }) => key));

export default function ResourcesAndGuides() {
  const [params, setParams] = useSearchParams();
  const searchParamsRef = useRef(params);
  useEffect(() => {
    searchParamsRef.current = new URLSearchParams(params);
  }, [params]);
  const activeView = VIEW_KEYS.has(params.get("resource_view"))
    ? params.get("resource_view")
    : "resources";
  const gameFilter = params.get("resource_game") || "";
  const resourceType = RESOURCE_TYPE_KEYS.has(params.get("resource_type"))
    ? params.get("resource_type")
    : "";
  const resourceVersion = params.get("resource_version") || "";
  const [search, setSearch] = useState(() => params.get("resource_q") || "");
  const page = Math.max(1, Number.parseInt(params.get("resource_page"), 10) || 1);
  const sort = SORT_KEYS.has(params.get("resource_sort")) ? params.get("resource_sort") : "newest";
  const debouncedSearch = useDebouncedValue(search);
  const pageSize = 8;
  const filtersQuery = useQuery({
    queryKey: ["resource-filters"],
    queryFn: getResourceFilters,
    enabled: activeView === "resources",
    staleTime: 5 * 60 * 1000,
  });
  const patchParams = useCallback(
    (changes) => {
      const next = new URLSearchParams(searchParamsRef.current);
      Object.entries(changes).forEach(([key, value]) => {
        if (value === "" || value == null) next.delete(key);
        else next.set(key, String(value));
      });
      searchParamsRef.current = next;
      setParams(next, { replace: true });
    },
    [setParams],
  );

  const resourcesQuery = useQuery({
    queryKey: [
      "resources",
      gameFilter,
      resourceType,
      resourceVersion,
      debouncedSearch,
      sort,
      page,
      pageSize,
    ],
    queryFn: () =>
      getResources(resourceType || undefined, gameFilter || undefined, {
        search: debouncedSearch.trim() || undefined,
        gameVersion: resourceVersion || undefined,
        sort,
        page,
        limit: pageSize,
      }),
    enabled: activeView === "resources",
    placeholderData: keepPreviousData,
  });
  const seedsQuery = useQuery({
    queryKey: ["seeds", debouncedSearch, sort, page, pageSize],
    queryFn: () =>
      getSeeds({
        search: debouncedSearch.trim() || undefined,
        sort,
        page,
        limit: pageSize,
      }),
    enabled: activeView === "seeds",
    placeholderData: keepPreviousData,
  });
  const resourcesPage = resourcesQuery.data || { items: [], has_next: false };
  const seedsPage = seedsQuery.data || { items: [], has_next: false };
  const resources = resourcesPage.items || [];
  const seeds = seedsPage.items || [];
  const resourcesStatus = resourcesQuery.isPending
    ? "loading"
    : resourcesQuery.isError
      ? "error"
      : "ready";
  const seedsStatus = seedsQuery.isPending ? "loading" : seedsQuery.isError ? "error" : "ready";
  const resourcesError =
    resourcesQuery.error instanceof ApiError
      ? resourcesQuery.error.message
      : "Не удалось загрузить материалы.";
  const seedsError =
    seedsQuery.error instanceof ApiError ? seedsQuery.error.message : "Не удалось загрузить сиды.";

  useEffect(() => {
    const query = debouncedSearch.trim();
    if (query !== (params.get("resource_q") || "")) {
      patchParams({ resource_q: query, resource_page: "" });
    }
  }, [debouncedSearch, params, patchParams]);

  return (
    <section id="resources" className="container-app py-12 sm:py-16">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Арсенал игрока</p>
          <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Материалы и миры
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
            Текстуры, шейдеры, моды, гайды по хоррорам и интересные миры — всё, что упоминается в
            роликах.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Раздел материалов"
          className="catalog-tabs flex self-start rounded-full border border-line bg-panel/60 p-1"
        >
          {VIEWS.map((view) => (
            <button
              key={view.key}
              type="button"
              id={`${view.key}-tab`}
              role="tab"
              aria-selected={activeView === view.key}
              aria-controls={`${view.key}-panel`}
              onClick={() =>
                patchParams({
                  resource_view: view.key === "resources" ? "" : view.key,
                  resource_page: "",
                })
              }
              className={cn(
                "interactive-control rounded-full px-3.5 py-1.5 text-sm transition-colors",
                activeView === view.key
                  ? "bg-violet font-semibold text-void"
                  : "text-mute hover:text-ink",
              )}
            >
              {view.label}
            </button>
          ))}
        </div>
      </div>

      <div className="catalog-toolbar mt-7 flex flex-col gap-3 rounded-2xl border border-line/80 bg-panel/35 p-3 sm:flex-row sm:items-center">
        <div className="relative block flex-1">
          <label htmlFor="resource-search" className="sr-only">
            Поиск по материалам
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
            aria-hidden="true"
          />
          <input
            id="resource-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Поиск по материалам и сидам…"
            className="field-control w-full pl-10 pr-10"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Очистить поиск"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-mute transition-colors hover:bg-panel2 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label className="relative block sm:w-48">
            <span className="sr-only">Сортировка материалов</span>
            <select
              value={sort}
              onChange={(event) =>
                patchParams({
                  resource_sort: event.target.value === "newest" ? "" : event.target.value,
                  resource_page: "",
                })
              }
              className="field-control w-full appearance-none pr-9"
            >
              <option value="newest">Сначала новые</option>
              <option value="title">По названию</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
          </label>
          <span className="hidden whitespace-nowrap rounded-full border border-line px-3 py-2 font-mono text-[11px] text-mute sm:inline-flex">
            {activeView === "resources" ? resources.length : seeds.length} на странице
          </span>
        </div>
      </div>

      {activeView === "resources" && (
        <>
          <div className="category-filters no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {GAME_FILTERS.map((filter) => (
              <button
                key={filter.key || "all"}
                type="button"
                onClick={() => patchParams({ resource_game: filter.key, resource_page: "" })}
                className={cn("chip whitespace-nowrap", gameFilter === filter.key && "chip-active")}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <label className="relative block sm:w-56">
              <span className="sr-only">Тип материала</span>
              <select
                aria-label="Тип материала"
                value={resourceType}
                onChange={(event) =>
                  patchParams({ resource_type: event.target.value, resource_page: "" })
                }
                className="field-control w-full appearance-none pr-9"
              >
                <option value="">Все типы</option>
                {RESOURCE_TYPES.map((type) => (
                  <option key={type.key} value={type.key}>
                    {type.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                aria-hidden="true"
              />
            </label>
            <label className="relative block sm:w-56">
              <span className="sr-only">Версия Minecraft</span>
              <select
                aria-label="Версия Minecraft"
                value={resourceVersion}
                onChange={(event) =>
                  patchParams({ resource_version: event.target.value, resource_page: "" })
                }
                className="field-control w-full appearance-none pr-9"
              >
                <option value="">Все версии</option>
                {(filtersQuery.data?.game_versions || []).map((version) => (
                  <option key={version} value={version}>
                    {version}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute"
                aria-hidden="true"
              />
            </label>
          </div>

          <div
            id="resources-panel"
            role="tabpanel"
            aria-labelledby="resources-tab"
            className="mt-6"
          >
            {resourcesStatus === "loading" && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="glass aspect-[4/5] animate-pulse rounded-2xl" />
                ))}
              </div>
            )}

            {resourcesStatus === "error" && (
              <EmptyState icon={AlertTriangle} text={resourcesError} tone="warning" />
            )}

            {resourcesStatus === "ready" && resources.length === 0 && (
              <>
                <EmptyState
                  icon={PackageOpen}
                  text="В этой категории пока нет материалов — загляните позже."
                />
                {page > 1 && (
                  <Pagination
                    page={page}
                    hasNext={false}
                    setPage={(nextPage) => patchParams({ resource_page: nextPage })}
                  />
                )}
              </>
            )}

            {resourcesStatus === "ready" && resources.length > 0 && (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {resources.map((resource) => (
                    <ResourceCard key={resource.id} resource={resource} />
                  ))}
                </div>
                <Pagination
                  page={page}
                  hasNext={resourcesPage.has_next}
                  setPage={(nextPage) => patchParams({ resource_page: nextPage })}
                />
              </>
            )}
          </div>
        </>
      )}

      {activeView === "seeds" && (
        <div id="seeds-panel" role="tabpanel" aria-labelledby="seeds-tab" className="mt-6">
          {seedsStatus === "loading" && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="glass aspect-[4/5] animate-pulse rounded-2xl" />
              ))}
            </div>
          )}

          {seedsStatus === "error" && (
            <EmptyState icon={AlertTriangle} text={seedsError} tone="warning" />
          )}

          {seedsStatus === "ready" && seeds.length === 0 && (
            <>
              <EmptyState
                icon={PackageOpen}
                text="Сидов пока нет — они появятся после следующего ролика."
              />
              {page > 1 && (
                <Pagination
                  page={page}
                  hasNext={false}
                  setPage={(nextPage) => patchParams({ resource_page: nextPage })}
                />
              )}
            </>
          )}

          {seedsStatus === "ready" && seeds.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {seeds.map((seed) => (
                  <SeedCard key={seed.id} seed={seed} />
                ))}
              </div>
              <Pagination
                page={page}
                hasNext={seedsPage.has_next}
                setPage={(nextPage) => patchParams({ resource_page: nextPage })}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Pagination({ page, hasNext, setPage }) {
  if (page === 1 && !hasNext) return null;
  return (
    <nav
      aria-label="Пагинация"
      className="catalog-pagination mt-8 flex items-center justify-center gap-2"
    >
      <button
        type="button"
        disabled={page === 1}
        onClick={() => setPage(page - 1)}
        className="interactive-control rounded-xl border border-line px-4 py-2 text-xs text-mute transition-colors hover:border-emerald/40 hover:text-emerald disabled:cursor-not-allowed disabled:bg-panel2 disabled:text-mute"
      >
        Назад
      </button>
      <span className="rounded-lg border border-line bg-panel/50 px-3 py-2 font-mono text-xs text-mute">
        Страница {page}
      </span>
      <button
        type="button"
        disabled={!hasNext}
        onClick={() => setPage(page + 1)}
        className="interactive-control rounded-xl border border-line px-4 py-2 text-xs text-mute transition-colors hover:border-emerald/40 hover:text-emerald disabled:cursor-not-allowed disabled:bg-panel2 disabled:text-mute"
      >
        Далее
      </button>
    </nav>
  );
}

function EmptyState({ icon: Icon, text, tone = "neutral" }) {
  return (
    <div className="catalog-empty glass flex flex-col items-center gap-3 rounded-2xl px-6 py-14 text-center">
      <Icon
        className={cn("h-8 w-8", tone === "warning" ? "text-violet" : "text-mute")}
        strokeWidth={1.6}
      />
      <p className="max-w-md text-sm text-mute">{text}</p>
    </div>
  );
}
