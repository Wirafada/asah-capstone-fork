import {
  DEFAULT_STOREFRONT_DESCRIPTION,
  DEFAULT_STOREFRONT_TITLE,
  buildStorefrontFaqs,
  buildStorefrontJsonLd as buildSharedStorefrontJsonLd,
  buildStorefrontSeoMetadata as buildSharedStorefrontSeoMetadata,
  resolveProductImageUrl,
  serializeJsonSafe,
  type StorefrontFaqItem,
  type StorefrontSeoMetadata,
} from '@fullstack/seo';
import type { PublicProduct } from '@/api/product';

export {
  DEFAULT_STOREFRONT_DESCRIPTION,
  DEFAULT_STOREFRONT_TITLE,
  type StorefrontSeoMetadata,
};

const JSON_LD_SCRIPT_ID = 'storefront-jsonld';

function isHttpsContext(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:';
}

export function resolvePublicProductImageUrl(
  product: PublicProduct,
  origin: string,
): string {
  return resolveProductImageUrl(product, origin, isHttpsContext());
}

export function buildStorefrontSeoMetadata(
  product: PublicProduct,
  origin: string,
): StorefrontSeoMetadata {
  return buildSharedStorefrontSeoMetadata(product, origin, isHttpsContext());
}

export function buildStorefrontJsonLd(
  product: PublicProduct,
  origin: string,
  faqs: StorefrontFaqItem[] = buildStorefrontFaqs(product),
): Record<string, unknown> {
  return buildSharedStorefrontJsonLd(product, origin, {
    faqs,
    requireHttps: isHttpsContext(),
  });
}

function upsertMetaTag(
  attribute: 'name' | 'property',
  key: string,
  content: string,
): void {
  if (typeof document === 'undefined') return;
  let element = Array.from(document.head.querySelectorAll('meta')).find(
    (meta) => meta.getAttribute(attribute) === key,
  );
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function setRobotsMeta(content: string): void {
  upsertMetaTag('name', 'robots', content);
}

export function removeStorefrontJsonLd(): void {
  if (typeof document === 'undefined') return;
  document.getElementById(JSON_LD_SCRIPT_ID)?.remove();
}

export function syncStorefrontHead(
  product: PublicProduct,
  origin: string = typeof window !== 'undefined'
    ? window.location.origin
    : 'https://example.com',
): void {
  if (typeof document === 'undefined') return;
  const meta = buildStorefrontSeoMetadata(product, origin);
  const faqs = buildStorefrontFaqs(product);
  const jsonLd = buildStorefrontJsonLd(product, origin, faqs);

  document.title = meta.title;
  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('name', 'robots', 'index, follow');
  upsertCanonicalLink(meta.canonicalUrl);

  upsertMetaTag('property', 'og:type', 'website');
  upsertMetaTag('property', 'og:locale', 'id_ID');
  upsertMetaTag('property', 'og:site_name', 'Usaha Gurame');
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('property', 'og:url', meta.canonicalUrl);
  upsertMetaTag('property', 'og:image', meta.imageUrl);

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);
  upsertMetaTag('name', 'twitter:image', meta.imageUrl);

  let script = document.getElementById(
    JSON_LD_SCRIPT_ID,
  ) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = JSON_LD_SCRIPT_ID;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = serializeJsonSafe(jsonLd);
}
