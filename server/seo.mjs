import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readProducts } from './catalog.mjs'
import sharp from 'sharp'
import { PRODUCT_UPLOAD_DIR } from './uploads.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const INDEX_FILE = path.resolve(__dirname, '../dist/index.html')
const ORIGIN = 'https://inkcredible.kennedyshome.com'
const DEFAULT_IMAGE = `${ORIGIN}/inkcredible-main-logo.jpg`
const META_PATTERN = /<!-- SEO_META_START -->[\s\S]*?<!-- SEO_META_END -->/
const LOCAL_PRODUCT_IMAGE = /^\/uploads\/products\/([a-f0-9-]{36}\.(?:jpe?g|png|webp|gif))$/i

function shareImageUrl(imageUrl) {
  const match = String(imageUrl || '').match(LOCAL_PRODUCT_IMAGE)
  if (!match) return absoluteUrl(imageUrl)
  const url = `${ORIGIN}/uploads/products/share/${match[1]}`
  // Refresh existing social caches when the preview design changes.
  return `${url}?v=3`
}

export async function renderProductShareImage(source) {
  // The original art is always contained, never cropped. A darkened, blurred
  // cover of that same art fills any unused space in the wide social card.
  const backdrop = await sharp(source, { limitInputPixels: 40_000_000 })
    .rotate().resize(1200, 630, { fit: 'cover' }).blur(28)
    .modulate({ brightness: 0.4 }).linear(0.75).jpeg({ quality: 85 }).toBuffer()
  const artwork = await sharp(source, { limitInputPixels: 40_000_000 })
    .rotate().resize(1140, 570, { fit: 'contain', background: '#00000000' })
    .png().toBuffer()
  return sharp(backdrop).composite([{ input: artwork, left: 30, top: 30 }])
    .jpeg({ quality: 88 }).toBuffer()
}

const PAGE_META = new Map([
  ['/', ['Handmade Pens, Stickers & Gifts | Inkcredible Pens', 'Shop handmade pens, funny vinyl stickers, scented car freshies, canvas prints and custom graphics from Inkcredible Pens in Ohio.']],
  ['/shop', ['Shop Pens, Stickers & Custom Gifts | Inkcredible', 'Browse handmade pens, sarcastic vinyl stickers, scented car freshies, canvas prints and custom creations from Inkcredible Pens.']],
  ['/pens', ['Handmade Beaded Pens | Inkcredible Pens', 'Shop colorful handmade beaded pens with funny sayings and personality, made to order by Inkcredible Pens in Ohio.']],
  ['/stickers', ['Funny Vinyl & Custom Stickers | Inkcredible Pens', 'Shop funny and sarcastic vinyl stickers, faith designs, encouragement, animal stickers and custom logo stickers from Inkcredible Pens.']],
  ['/freshies', ['Handmade Scented Car Freshies | Inkcredible Pens', 'Shop handmade scented car freshies and choose a fragrance to personalize your ride. Explore custom photo freshies at Inkcredible Pens.']],
  ['/canvas', ['Canvas Prints | Inkcredible', 'Turn your favorite image into a custom canvas print.']],
  ['/custom', ['Custom Creations | Inkcredible', 'Order custom graphics, signs, cards, stickers, banners, and more.']],
  ['/contact', ['Contact Inkcredible Pens | Orders & Custom Gifts', 'Contact Inkcredible Pens for help with your order, product questions or a custom project. Get in touch with our Ohio handmade gift shop.']],
  ['/shipping-returns', ['Shipping & Returns | Inkcredible', 'Inkcredible shipping rates, return eligibility, custom-product policy, and help for damaged orders.']],
])

const CUSTOM_META = new Map([
  ['logo-stickers', ['Custom Logo Stickers | Inkcredible', 'Upload your logo and order custom stickers made for your business.']],
  ['large-prints', ['Large Custom Prints | Inkcredible Graphics', 'Enter a finished size, upload an image, and request a free quote for a large custom print.']],
  ['vehicle-decals', ['Large Custom Prints | Inkcredible Graphics', 'Enter a finished size, upload an image, and request a free quote for a large custom print.']],
  ['banners', ['Custom Banners | Inkcredible', 'Create a custom banner for your business, event, or celebration.']],
  ['canvas', ['Custom Canvas Prints | Inkcredible', 'Upload a photo and create a custom canvas print.']],
  ['business-cards', ['Custom Business Cards | Inkcredible', 'Order custom business cards designed and printed by Inkcredible.']],
  ['thank-you-cards', ['Custom Thank-You Cards | Inkcredible', 'Order branded thank-you cards for your small business.']],
  ['photo-freshie', ['Custom Photo Freshie | Inkcredible', 'Turn a favorite photo into a custom scented car freshie.']],
])

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function xmlEscape(value) {
  return htmlEscape(value)
}

function jsonLd(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

function absoluteUrl(value, fallback = DEFAULT_IMAGE) {
  const input = String(value || '').trim()
  if (!input) return fallback
  try {
    return new URL(input, ORIGIN).href
  } catch {
    return fallback
  }
}

function metaBlock({ title, description, pathname, image = DEFAULT_IMAGE, shareImage = image, type = 'website', structuredData, noindex = false }) {
  const canonical = `${ORIGIN}${pathname === '/' ? '/' : pathname}`
  const safeTitle = htmlEscape(title)
  const safeDescription = htmlEscape(description)
  const safeCanonical = htmlEscape(canonical)
  const safeImage = htmlEscape(absoluteUrl(shareImage))
  const data = structuredData || {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: 'Inkcredible',
    url: ORIGIN,
    image: DEFAULT_IMAGE,
    email: 'inkcredible.pens@gmail.com',
    sameAs: [
      'https://www.facebook.com/profile.php?id=61560788565817',
      'https://www.facebook.com/profile.php?id=61584172868010',
    ],
  }

  return `<!-- SEO_META_START -->
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}" />
    ${noindex ? '<meta name="robots" content="noindex" />' : ''}
    <link rel="canonical" href="${safeCanonical}" />
    <meta property="og:type" content="${htmlEscape(type)}" />
    <meta property="og:site_name" content="Inkcredible" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDescription}" />
    <meta property="og:url" content="${safeCanonical}" />
    <meta property="og:image" content="${safeImage}" />
    <meta property="og:image:alt" content="${htmlEscape(title)}" />
    ${shareImage !== image ? '<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />' : ''}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDescription}" />
    <meta name="twitter:image" content="${safeImage}" />
    <script type="application/ld+json">${jsonLd(data)}</script>
    <!-- SEO_META_END -->`
}

function cleanPathname(value) {
  const pathname = String(value || '/').split('?')[0].replace(/\/+$/, '') || '/'
  return pathname.startsWith('/') ? pathname : `/${pathname}`
}

function publicProducts(products) {
  return products.filter((product) => product && !product.hidden && product.id)
}

function merchantProducts(products) {
  return publicProducts(products).filter((product) => product.imageUrl && Number.isFinite(Number(product.price)))
}

function merchantText(value, maxLength) {
  return Array.from(String(value ?? ''))
    .filter((character) => {
      const code = character.codePointAt(0)
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)
    })
    .join('')
    .trim()
    .slice(0, maxLength)
}


const CATEGORY_LINKS = [
  ['/pens', 'Pens', 'Handmade beaded pens', 'Colorful handmade pens with sarcastic sayings and personality.'],
  ['/stickers', 'Stickers', 'Funny vinyl stickers', 'Browse funny, sarcastic, faith, animal and encouragement designs, or order custom logo stickers.'],
  ['/freshies', 'Car Freshies', 'Scented car freshies', 'Find a freshie design and choose a scent for your car.'],
  ['/canvas', 'Canvas', 'Canvas prints', 'Explore wall art and create custom canvas prints from your photos.'],
  ['/custom', 'Custom', 'Custom studio', 'Explore logo stickers, banners, large prints, business cards, thank-you cards and photo freshies.'],
]

function shortenText(value, maxLength) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  const chars = Array.from(text)
  if (chars.length <= maxLength) return text
  const prefix = chars.slice(0, maxLength - 1).join('')
  const boundary = prefix.lastIndexOf(' ')
  return (boundary > prefix.length * 0.7 ? prefix.slice(0, boundary) : prefix).trimEnd() + '…'
}

function productTitle(product) {
  const suffix = ' | Inkcredible'
  return shortenText(product.name, 60 - suffix.length) + suffix
}

function publicImageUrl(value) {
  if (!value) return ''
  try {
    const url = new URL(String(value), ORIGIN)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

function productLink(product) {
  return '/product/' + encodeURIComponent(String(product.id))
}

function productImageHtml(product) {
  const image = publicImageUrl(product.imageUrl)
  return image ? '<img src="' + htmlEscape(image) + '" alt="' + htmlEscape(product.name) + '" width="240" height="240" loading="lazy" decoding="async" style="object-fit:contain;max-width:100%;height:auto" />' : ''
}

function productPriceHtml(product) {
  const price = Number(product.price)
  return product.price != null && Number.isFinite(price) && price >= 0
    ? '<p>' + (product.optionGroups?.length ? 'From ' : '') + '$' + price.toFixed(2) + (product.inventoryQuantity === 0 ? ' · Sold out' : '') + '</p>'
    : ''
}

// A visible, lightweight initial storefront, identical for all visitors.
// React replaces this markup when createRoot mounts; no crawler-only content.
function initialStorefront(route, products, product, title, description) {
  const category = CATEGORY_LINKS.find(([href]) => href === route)
  const nav = '<nav aria-label="Shop categories"><a href="/">Home</a> · <a href="/shop">Shop</a> · ' + CATEGORY_LINKS.map(([href, , label]) => '<a href="' + href + '">' + htmlEscape(label) + '</a>').join(' · ') + '</nav>'
  const wrap = (body) => '<main class="mx-auto max-w-6xl px-4 py-8" aria-label="Inkcredible Pens">' + nav + body + '<footer><p><a href="/contact">Contact</a> · <a href="/shipping-returns">Shipping &amp; returns</a></p></footer></main>'
  if (product) {
    return wrap('<article><h1>' + htmlEscape(product.name) + '</h1>' + productImageHtml(product) + '<p>' + htmlEscape(product.category) + '</p><p>' + htmlEscape(product.tagline) + '</p>' + productPriceHtml(product) + '<p>' + htmlEscape(product.description) + '</p><p>Loading shopping options…</p></article>')
  }
  if (route.startsWith('/product/')) return wrap('<h1>Product not found</h1><p>This product is no longer available. <a href="/shop">Browse the shop</a>.</p>')
  const headline = route === '/' ? 'Sarcastic pens. Stickers that slap. Freshies & canvas with attitude.' : route === '/shop' ? 'Shop handmade pens, stickers and custom gifts' : category ? category[2] : title.split(' | ')[0]
  let body = '<h1>' + htmlEscape(headline) + '</h1><p>' + htmlEscape(description) + '</p>'
  if (route === '/' || route === '/shop') {
    body += '<img src="/inkcredible-main-logo.jpg" alt="Inkcredible Pens logo" width="240" height="120" style="object-fit:contain;max-width:100%;height:auto" /><section><h2>Shop by category</h2>' + CATEGORY_LINKS.map(([href, , label, blurb]) => '<h3><a href="' + href + '">' + htmlEscape(label) + '</a></h3><p>' + htmlEscape(blurb) + '</p>').join('') + '</section>'
  }
  if (route === '/' || category) {
    const available = publicProducts(products).filter(p => (!category || p.category === category[1]) && p.imageUrl)
    const selected = (category ? available : CATEGORY_LINKS.flatMap(([,name]) => available.filter(p => p.category === name).slice(0, 2))).slice(0, 12)
    if (selected.length) body += '<section><h2>' + (category ? 'Browse products' : 'Explore the catalog') + '</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:16px">' + selected.map(p => '<article><a href="' + htmlEscape(productLink(p)) + '">' + productImageHtml(p) + '<h3>' + htmlEscape(p.name) + '</h3></a>' + productPriceHtml(p) + '<p>' + htmlEscape(p.tagline) + '</p></article>').join('') + '</div></section>'
  }
  if (route === '/custom') body += '<section><h2>Custom projects</h2><ul>' + [...CUSTOM_META].filter(([slug]) => slug !== 'vehicle-decals').map(([slug, [label]]) => '<li><a href="/custom/' + slug + '">' + htmlEscape(label.split(' | ')[0]) + '</a></li>').join('') + '</ul></section>'
  return wrap(body)
}

function withStorefront(index, metadata, body) {
  // Function replacements preserve literal dollar signs in catalog data.
  return index.replace(META_PATTERN, () => metaBlock(metadata))
    .replace(/<div id="root"><\/div>/, () => '<div id="root">' + body + '</div>')
}

export function renderSeoDocument(pathname, products = readProducts()) {
  const index = readFileSync(INDEX_FILE, 'utf8')
  const route = cleanPathname(pathname)
  let productId = null
  if (route.startsWith('/product/')) {
    try { productId = decodeURIComponent(route.slice('/product/'.length)) } catch { productId = '' }
  }
  const product = productId ? publicProducts(products).find((item) => String(item.id) === productId) : null

  if (product) {
    const title = productTitle(product)
    const description = product.description || product.tagline || `Shop ${product.name} from Inkcredible.`
    const canonicalPath = `/product/${encodeURIComponent(product.id)}`
    const image = absoluteUrl(product.imageUrl)
    const availability = product.inventoryQuantity === 0 ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock'
    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description,
      image: [image],
      sku: String(product.id),
      brand: { '@type': 'Brand', name: 'Inkcredible' },
      offers: {
        '@type': 'Offer',
        url: `${ORIGIN}${canonicalPath}`,
        priceCurrency: 'USD',
        price: Number(product.price || 0).toFixed(2),
        availability,
      },
    }
    return withStorefront(index, { title, description: shortenText(description, 160), pathname: canonicalPath, image, shareImage: shareImageUrl(product.imageUrl), type: 'product', structuredData }, initialStorefront(route, products, product, title, description))
  }

  if (productId !== null) {
    return withStorefront(index, {
      title: 'Product not found | Inkcredible',
      description: 'This Inkcredible product is no longer available.',
      pathname: route,
      noindex: true,
    }, initialStorefront(route, products, null, 'Product not found', 'This product is no longer available.'))
  }

  const customSlug = route.startsWith('/custom/') ? route.slice('/custom/'.length) : null
  const knownDetails = (customSlug && CUSTOM_META.get(customSlug)) || PAGE_META.get(route)
  const details = knownDetails || ['Page not found | Inkcredible', 'Browse the Inkcredible Pens shop to find what you are looking for.']
  return withStorefront(index, { title: details[0], description: details[1], pathname: route, noindex: !knownDetails }, initialStorefront(route, products, null, details[0], details[1]))
}

export function sitemapXml(products = readProducts()) {
  const staticPaths = [...PAGE_META.keys(), ...[...CUSTOM_META.keys()].map((slug) => `/custom/${slug}`)]
  const productPaths = publicProducts(products).map((product) => `/product/${encodeURIComponent(product.id)}`)
  const urls = [...new Set([...staticPaths, ...productPaths])]
  const body = urls.map((route) => `  <url><loc>${xmlEscape(`${ORIGIN}${route === '/' ? '/' : route}`)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}

export function merchantFeedXml(products = readProducts()) {
  const items = merchantProducts(products).map((product) => {
    const id = merchantText(product.id, 50)
    const title = merchantText(product.name, 150)
    const description = merchantText(product.description || product.tagline || `Shop ${product.name} from Inkcredible.`, 5000)
    const link = `${ORIGIN}/product/${encodeURIComponent(product.id)}`
    const image = absoluteUrl(product.imageUrl)
    const availability = product.inventoryQuantity === 0 ? 'out of stock' : 'in stock'
    const category = merchantText(product.category || 'Handmade products', 750)
    return `    <item>
      <g:id>${xmlEscape(id)}</g:id>
      <g:title>${xmlEscape(title)}</g:title>
      <g:description>${xmlEscape(description)}</g:description>
      <g:link>${xmlEscape(link)}</g:link>
      <g:image_link>${xmlEscape(image)}</g:image_link>
      <g:availability>${availability}</g:availability>
      <g:price>${Number(product.price).toFixed(2)} USD</g:price>
      <g:condition>new</g:condition>
      <g:brand>Inkcredible</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:product_type>${xmlEscape(category)}</g:product_type>
    </item>`
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>Inkcredible Products</title>
    <link>${ORIGIN}</link>
    <description>Live product catalog for Inkcredible handmade and custom products.</description>
${items}
  </channel>
</rss>
`
}

export function mountSeo(app) {
  // Keep every product's original photo intact while filling the wide social card.
  app.get('/uploads/products/share/:name', async (req, res, next) => {
    const name = String(req.params.name || '')
    if (!LOCAL_PRODUCT_IMAGE.test(`/uploads/products/${name}`)) return res.sendStatus(404)
    try {
      const image = await renderProductShareImage(path.join(PRODUCT_UPLOAD_DIR, name))
      res.type('jpeg').set('Cache-Control', 'public, max-age=86400').send(image)
    } catch (error) {
      if (error.code === 'ENOENT') return res.sendStatus(404)
      next(error)
    }
  })
  app.get('/sitemap.xml', (_req, res) => {
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(sitemapXml())
  })
  app.get('/google-products.xml', (_req, res) => {
    res.type('application/xml').set('Cache-Control', 'public, max-age=900').send(merchantFeedXml())
  })
  app.get(['/', '/shop', '/pens', '/stickers', '/freshies', '/canvas', '/custom', '/contact', '/shipping-returns', '/custom/*page', '/product/:id'], (req, res, next) => {
    try {
      res.type('html').set('Cache-Control', 'public, max-age=300').send(renderSeoDocument(req.path))
    } catch (error) {
      next(error)
    }
  })
}
