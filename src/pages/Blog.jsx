import { useEffect, useMemo, useRef, useState } from 'react';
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
// more categories than this: the rest go into a "More" menu (all pills show in a scrolling row on phones)
const MAX_VISIBLE_PILLS = 5;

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
  const activeCategory = searchParams.get('category') || '';

  // Categories are managed in Sanity ("Blog category"): the admin adds, renames, reorders or hides them there.
  const [managed, setManaged] = useState(null);
  const categories = useMemo(() => {
    const counts = new Map();
    posts.forEach((p) => p.category && counts.set(p.category, (counts.get(p.category) || 0) + 1));
    // only categories that actually have articles; keep the admin's order
    if (managed && managed.length) return managed.filter((c) => counts.has(c));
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
    const onDown = (e) => moreRef.current && !moreRef.current.contains(e.target) && setMoreOpen(false);
    const onKey = (e) => e.key === 'Escape' && setMoreOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);
  const visibleCategories = useMemo(() => {
    if (narrow || categories.length <= MAX_VISIBLE_PILLS) return categories;
    const head = categories.slice(0, MAX_VISIBLE_PILLS);
    // a category picked from the menu takes the last visible slot so the selection is never hidden
    if (activeCategory && categories.includes(activeCategory) && !head.includes(activeCategory)) {
      head[MAX_VISIBLE_PILLS - 1] = activeCategory;
    }
    return head;
  }, [categories, narrow, activeCategory]);
  const moreCategories = categories.filter((c) => !visibleCategories.includes(c));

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
    () => (activeCategory ? searchMatches.filter((p) => p.category === activeCategory) : searchMatches),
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
  const hasFilter = Boolean(query || activeCategory);
  const clearAll = () => setSearchParams(new URLSearchParams(), { replace: true });
  const searchInput = useRef(null);
  // name what is actually applied: a search alone isn't a "filter"
  const clearLabel = query && activeCategory ? 'Clear all' : query ? 'Clear search' : 'Clear category';
  const resultText = hasFilter
    ? `${filtered.length} ${filtered.length === 1 ? 'article' : 'articles'}` +
      (query ? ` for “${query}”` : '') +
      (activeCategory ? ` in ${activeCategory}` : '')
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

  return (
    <>
      <header className="about-hero">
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
          {categories.length > 0 && (
            <div className="blog-pills" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={`blog-pill${activeCategory ? '' : ' is-active'}`}
                aria-pressed={!activeCategory}
                onClick={() => setFilter('category', '')}
              >
                All <span className="blog-pill__count">{searchMatches.length}</span>
              </button>
              {visibleCategories.map((c) => {
                const count = categoryCounts[c] || 0;
                const isActive = activeCategory === c;
                return (
                  <button
                    key={c}
                    type="button"
                    className={`blog-pill${isActive ? ' is-active' : ''}`}
                    aria-pressed={isActive}
                    disabled={count === 0 && !isActive}
                    onClick={() => setFilter('category', isActive ? '' : c)}
                  >
                    {c} <span className="blog-pill__count">{count}</span>
                  </button>
                );
              })}
              {moreCategories.length > 0 && (
                <div className="blog-more" ref={moreRef}>
                  <button
                    type="button"
                    className="blog-pill blog-pill--more"
                    aria-haspopup="true"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((o) => !o)}
                  >
                    More
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {moreOpen && (
                    <ul className="blog-more__menu">
                      {moreCategories.map((c) => {
                        const count = categoryCounts[c] || 0;
                        return (
                          <li key={c}>
                            <button
                              type="button"
                              className="blog-more__item"
                              disabled={count === 0}
                              onClick={() => {
                                setFilter('category', c);
                                setMoreOpen(false);
                              }}
                            >
                              <span>{c}</span>
                              <span className="blog-pill__count">{count}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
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
