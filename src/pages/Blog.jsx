import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import Pagination, { scrollToList, usePageParam } from '../components/Pagination';
import Nav from '../components/Nav';
import Footer from '../components/Footer';
import BlogCard from '../components/BlogCard';
import usePage from '../hooks/usePage';
import useReveal from '../hooks/useReveal';
import useMotion from '../hooks/useMotion';
import { sanityFetch } from '../lib/sanity';
import { SITE_CSS } from '../styles/site';
import { SEO } from '../lib/seoPages';

// 15 = five full rows of the three-column grid
const BLOG_PAGE_SIZE = 15;
const PILL_GAP = 8;

export default function Blog() {
  usePage({
    title: SEO['/blog'].title,
    description: SEO['/blog'].description,
    path: '/blog',
    css: SITE_CSS,
  });
  useMotion();

  const [posts, setPosts] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  // several categories can be on at once (?category=A&category=B): an article shows if it is in any of them
  const activeCats = searchParams.getAll('category').filter(Boolean);
  const activeCategory = activeCats.join(', ');

  // Categories are managed in Sanity ("Blog category"): the admin adds, renames, reorders or hides them there.
  const [managed, setManaged] = useState(null);
  const categories = useMemo(() => {
    const counts = new Map();
    posts.forEach((p) => p.category && counts.set(p.category, (counts.get(p.category) || 0) + 1));
    // every category the admin has set up shows, in their order; ones with no articles yet appear greyed out (0)
    if (managed && managed.length) return managed;
    // not set up in the CMS yet: fall back to whatever the posts use, most-used first
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  }, [posts, managed]);

  // too many pills: the first few stay, the rest move into a "More" menu
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e) => setNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  useEffect(() => {
    if (!moreOpen) return undefined;
    // on phones the options live in a bottom sheet with its own backdrop, so no outside-click handler there
    const onDown = (e) => !narrow && moreRef.current && !moreRef.current.contains(e.target) && setMoreOpen(false);
    const onKey = (e) => e.key === 'Escape' && setMoreOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen, narrow]);
  // bottom sheet open: keep the page behind it from scrolling
  useEffect(() => {
    if (!(narrow && moreOpen)) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [narrow, moreOpen]);
  // Pills never wrap: as many as fit on one line stay, the rest go into "More"
  // (on phones the rest open in a bottom sheet). Widths are measured from a hidden copy of the row.
  const pillsRef = useRef(null);
  const measureRef = useRef(null);
  const [fitCount, setFitCount] = useState(null);
  const measureKey = categories.join('|');
  const recompute = () => {
    const box = pillsRef.current;
    const row = measureRef.current;
    if (!box || !row) return;
    const w = Array.from(row.children).map((el) => el.offsetWidth);
    if (w.length < 2) return;
    const room = box.clientWidth - 4; // small safety margin so a pill never touches the edge
    const allW = w[0];
    const moreW = w[w.length - 1];
    const catW = w.slice(1, -1);
    const total = allW + catW.reduce((a, b) => a + b + PILL_GAP, 0);
    if (total <= room) return setFitCount(catW.length);
    let k = 0;
    let used = allW + PILL_GAP + moreW;
    while (k < catW.length && used + catW[k] + PILL_GAP <= room) {
      used += catW[k] + PILL_GAP;
      k += 1;
    }
    setFitCount(k);
  };
  useLayoutEffect(() => {
    recompute();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(recompute);
    const box = pillsRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(recompute);
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureKey, narrow, posts.length, query]);
  // safety net: if the real row is still wider than its box after painting, drop one more pill into "More"
  useLayoutEffect(() => {
    const box = pillsRef.current;
    if (!box || box.scrollWidth <= box.clientWidth + 1) return;
    const shown = fitCount == null ? categories.length : fitCount;
    if (shown > 0) setFitCount(shown - 1);
  });
  const visibleCategories = useMemo(() => {
    const max = fitCount == null ? categories.length : fitCount;
    if (categories.length <= max) return categories;
    const head = categories.slice(0, max);
    return head;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, narrow, fitCount]);
  // desktop: the overflow button reads "More filters" (phones use the filter icon button instead)
  const moreLabel = 'More filters';
  const moreCategories = categories.filter((c) => !visibleCategories.includes(c));
  // selections made inside the menu: shown on the More button so they are never invisible
  const moreSelected = moreCategories.filter((c) => activeCats.includes(c)).length;

  // search narrows the list first; each pill's count then reflects that search
  const searchMatches = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return posts.filter((p) => {
      const hay = [p.title, p.excerpt, p.category].join(' ').toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [posts, query]);

  const categoryCounts = useMemo(() => {
    const counts = {};
    searchMatches.forEach((p) => p.category && (counts[p.category] = (counts[p.category] || 0) + 1));
    return counts;
  }, [searchMatches]);

  const filtered = useMemo(
    () => (activeCats.length ? searchMatches.filter((p) => activeCats.includes(p.category)) : searchMatches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchMatches, activeCategory]
  );

  const { page, totalPages, start, end } = usePageParam(searchParams, filtered.length, BLOG_PAGE_SIZE);
  // re-scan on page/filter change so the new cards fade in
  useReveal([page, filtered.length, query, activeCategory]);

  // any filter change goes back to page 1 (drops ?page)
  const setFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: key === 'q' });
  };
  const toggleCategory = (c) => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    next.delete('category');
    (activeCats.includes(c) ? activeCats.filter((x) => x !== c) : [...activeCats, c]).forEach((x) => next.append('category', x));
    setSearchParams(next);
  };
  const clearCategories = () => setFilter('category', '');
  // un-select only what was picked inside the sheet, in one update
  const clearMoreSelection = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    next.delete('category');
    activeCats.filter((c) => !moreCategories.includes(c)).forEach((x) => next.append('category', x));
    setSearchParams(next);
  };
  const hasFilter = Boolean(query || activeCategory);
  const clearAll = () => setSearchParams(new URLSearchParams(), { replace: true });
  const searchInput = useRef(null);
  // name what is actually applied: a search alone isn't a "filter"
  const clearLabel = query && activeCategory ? 'Clear all' : query ? 'Clear search' : activeCats.length > 1 ? 'Clear categories' : 'Clear category';
  const resultText = hasFilter
    ? `${filtered.length} ${filtered.length === 1 ? 'article' : 'articles'}` +
      (query ? ` for “${query}”` : '')
    : '';
  const toTop = () => scrollToList('blogGrid');

  useEffect(() => {
    let alive = true;
    sanityFetch(
      `{"posts": *[_type=="post" && hidden != true] | order(date desc){title, excerpt, "category": coalesce(blogCategory->title, category), "slug": slug.current, "image": image.asset->url}, "categories": *[_type=="blogCategory" && showInFilter != false] | order(order asc, title asc){title}}`
    )
      .then((result) => {
        if (!alive || !result) return;
        setPosts(result.posts || []);
        setManaged((result.categories || []).map((c) => c.title).filter(Boolean));
      })
      .catch((err) => console.error('Could not load blog posts from Sanity', err));
    return () => {
      alive = false;
    };
  }, []);

  // phones: one filter button beside the search opens a bottom sheet with every category
  const sheet = moreOpen && narrow && createPortal(
    <div className="blog-sheet" role="dialog" aria-modal="true" aria-label="Filters">
      <button type="button" className="blog-sheet__backdrop" aria-label="Close" onClick={() => setMoreOpen(false)} />
      <div className="blog-sheet__panel">
        <span className="blog-sheet__handle" aria-hidden="true" />
        <div className="blog-sheet__head">
          <h2 className="blog-sheet__title">Filters</h2>
          <button type="button" className="blog-sheet__close" aria-label="Close" onClick={() => setMoreOpen(false)}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="blog-sheet__pills">
          {categories.map((c) => {
            const count = categoryCounts[c] || 0;
            const isActive = activeCats.includes(c);
            return (
              <button
                key={c}
                type="button"
                className={`blog-pill${isActive ? ' is-active' : ''}`}
                aria-pressed={isActive}
                disabled={count === 0 && !isActive}
                onClick={() => toggleCategory(c)}
              >
                {c} <span className="blog-pill__count">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="blog-sheet__foot">
          {activeCats.length > 0 && (
            <button type="button" className="blog-sheet__clear" onClick={clearCategories}>
              Clear
            </button>
          )}
          <button type="button" className="blog-sheet__done" onClick={() => setMoreOpen(false)}>
            Show {filtered.length} {filtered.length === 1 ? 'article' : 'articles'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );

  return (
    <>
      <header className="about-hero blog-hero">
        <Nav />

        <div className="about-hero__content content-wrap reveal">
          <h1 className="about-hero__title">Our Blog</h1>
          <p className="about-hero__body">
            We export certified organic fresh and processed produce and ingredients, sourced from origin and delivered
            globally with a focus on quality, compliance, and seamless logistics.
          </p>
        </div>
      </header>

      <main id="main">

      <div className="blog-banner blog-banner--curtain">
        <img src="/webimg/blog-banner.webp" alt="" />
      </div>

      <section className="blog-grid blog-grid--curtain" id="blogGrid">
        <div className="content-wrap blog-toolbar">
          <form className="blog-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="9" cy="9" r="6.5" stroke="#45454c" strokeWidth="1.6" />
              <line x1="13.6" y1="13.6" x2="18" y2="18" stroke="#45454c" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              className="blog-search__input"
              placeholder="Search articles"
              aria-label="Search articles"
              autoComplete="off"
              ref={searchInput}
              value={query}
              onChange={(e) => setFilter('q', e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="blog-search__clear"
                aria-label="Clear search"
                onClick={() => {
                  setFilter('q', '');
                  searchInput.current?.focus();
                }}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </form>
          {narrow && categories.length > 0 && (
            <button
              type="button"
              className={`blog-filter-btn${activeCats.length ? ' has-selection' : ''}`}
              aria-label={activeCats.length ? `Filters, ${activeCats.length} selected` : 'Filters'}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(true)}
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3 5.5h14M6 10h8M8.5 14.5h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              {activeCats.length > 0 && <span className="blog-filter-btn__badge">{activeCats.length}</span>}
            </button>
          )}
          {!narrow && categories.length > 0 && (
            <div className="blog-pills-wrap">
            <div className="blog-pills-measure" ref={measureRef} aria-hidden="true">
              <span className="blog-pill">All <span className="blog-pill__count">{searchMatches.length}</span></span>
              {categories.map((c) => (
                <span key={c} className="blog-pill">{c} <span className="blog-pill__count">{categoryCounts[c] || 0}</span></span>
              ))}
              <span className="blog-pill blog-pill--more has-selection">{moreLabel} <span className="blog-pill__count blog-pill__count--sel">{categories.length}</span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" /></span>
            </div>
            <div className="blog-pills" role="group" aria-label="Filter by category" ref={pillsRef}>
              <button
                type="button"
                className={`blog-pill${activeCategory ? '' : ' is-active'}`}
                aria-pressed={!activeCategory}
                onClick={clearCategories}
              >
                All <span className="blog-pill__count">{searchMatches.length}</span>
              </button>
              {visibleCategories.map((c) => {
                const count = categoryCounts[c] || 0;
                const isActive = activeCats.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    className={`blog-pill${isActive ? ' is-active' : ''}`}
                    aria-pressed={isActive}
                    disabled={count === 0 && !isActive}
                    onClick={() => toggleCategory(c)}
                  >
                    {c} <span className="blog-pill__count">{count}</span>
                  </button>
                );
              })}
              {moreCategories.length > 0 && (
                <div className="blog-more" ref={moreRef}>
                  <button
                    type="button"
                    className={`blog-pill blog-pill--more${moreSelected ? ' has-selection' : ''}`}
                    aria-haspopup="true"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((o) => !o)}
                  >
                    {moreLabel}
                    {moreSelected > 0 && <span className="blog-pill__count blog-pill__count--sel">{moreSelected}</span>}
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {moreOpen && !narrow && (
                    <div className="blog-more__menu" role="group" aria-label="More categories">
                      {moreCategories.map((c) => {
                        const count = categoryCounts[c] || 0;
                        const isActive = activeCats.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            className={`blog-pill${isActive ? ' is-active' : ''}`}
                            aria-pressed={isActive}
                            disabled={count === 0 && !isActive}
                            onClick={() => toggleCategory(c)}
                          >
                            {c} <span className="blog-pill__count">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>
          )}
          {sheet}
          <p className="blog-toolbar__count" role="status" aria-live="polite">
            {posts.length > 0 && hasFilter && (
              <>
                <span>{resultText}</span>
                <button type="button" className="blog-toolbar__clear" onClick={clearAll}>
                  {clearLabel}
                </button>
              </>
            )}
          </p>
        </div>
        <div key={`${page}|${query}|${activeCategory}`} className="content-wrap blog-grid__inner reveal-stagger" id="blogGridInner">
          {filtered.slice(start, end).map((post) => (
            <BlogCard key={post.slug} post={post} />
          ))}
        </div>
        {posts.length > 0 && filtered.length === 0 && (
          <div className="content-wrap blog-empty">
            <span className="blog-empty__icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 20 20" fill="none">
                <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" />
                <line x1="13.6" y1="13.6" x2="18" y2="18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <h3 className="blog-empty__title">No articles found</h3>
            <p>
              {query
                ? `Nothing matches “${query}”${activeCategory ? ` in ${activeCategory}` : ''}. Try a different keyword${
                    activeCategory ? ' or another category' : ''
                  }.`
                : `There are no articles in ${activeCategory} yet.`}
            </p>
            <button type="button" className="blog-empty__btn" onClick={clearAll}>
              {clearLabel}
            </button>
          </div>
        )}
        <div className="content-wrap">
          <Pagination page={page} totalPages={totalPages} onNavigate={toTop} label="Blog pages" />
        </div>
      </section>

      </main>


      <Footer />
    </>
  );
}
