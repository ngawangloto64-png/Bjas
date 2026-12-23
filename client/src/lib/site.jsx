// Site configuration – every public-portal text and image the system administrator can change.
// SITE_SCHEMA is the single list of fields: the admin "Site configuration" page is generated from it
// and the public pages read values through useSite(). Values not set by the admin fall back to `def`.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, publicImage } from './api';

export const SITE_SCHEMA = [
  {
    group: 'Journal identity', description: 'Name, logo and publisher shown in the header, footer and page titles.',
    fields: [
      { key: 'journalName', label: 'Journal name', def: 'Bhutan Journal of Animal Science', hint: 'Used in the browser tab title, footer and page headings. The public header shows the Header banner instead.' },
      { key: 'shortName', label: 'Short name / acronym', def: 'BJAS', hint: 'Shown on the book spine and in page headings.' },
      { key: 'logo', label: 'Logo image', type: 'image', hint: 'Square image works best. Shown in the signed-in dashboard (the public header uses the Header banner). Leave empty to use the BJAS badge.' },
      { key: 'tagline', label: 'Header tagline', hint: 'Shown under the banner in the public header.', def: 'Peer-reviewed · Open access · Published annually since 2016' },
      { key: 'issn', label: 'ISSN', def: '2520-0194' },
      { key: 'publisherLine', label: 'Top bar publisher line', hint: 'Separate the names with a middle dot ( · ). Each name also slides in during the opening animation.', def: 'National Livestock Research Centre · Department of Livestock · Ministry of Agriculture and Livestock' },
    ],
  },
  {
    group: 'Opening animation', description: 'Plays when the website is opened at its home address: the logo appears in a round disc, a ring draws around it, then the names from the "Top bar publisher line" slide in one by one.',
    fields: [
      { key: 'introLogo', label: 'Logo in the animation', type: 'image', hint: 'Square image works best; it is shown inside a white round disc. Leave empty to use the default logo.' },
    ],
  },
  {
    group: 'Header banner', description: 'The wide picture banner shown as the logo at the top of every public page. It replaces the journal name there.',
    fields: [
      { key: 'bannerImage', label: 'Banner image', type: 'image', aspect: 'wide', hint: 'A wide, short image works best (about 5.5 : 1, for example 1920 × 345). Leave empty to use the default BJAS banner.' },
    ],
  },
  {
    group: 'Home page hero', description: 'The dark banner at the top of the public home page.',
    fields: [
      { key: 'heroBadge', label: 'Badge text', def: 'Peer-reviewed · Open access · Since 2016' },
      { key: 'heroTitle', label: 'Headline (start)', def: 'Advancing livestock' },
      { key: 'heroHighlight', label: 'Headline (highlighted word)', def: 'science', hint: 'Shown in the golden gradient.' },
      { key: 'heroTitleEnd', label: 'Headline (end)', def: 'for Bhutan' },
      { key: 'heroSubtitle', label: 'Sub-heading', type: 'textarea', def: 'Research on livestock production, animal health, nutrition, breeding, dairy, poultry and fisheries – from the National Livestock Research Centre.' },
      { key: 'heroChip', label: 'Floating chip text', def: 'Double-blind peer review' },
    ],
  },
  {
    group: 'Home page book', description: 'The 3D journal volume in the hero. Upload a cover picture, or leave it empty to use the current issue’s cover (or the designed cover if the issue has none).',
    fields: [
      { key: 'bookCoverImage', label: 'Book cover picture', type: 'image', aspect: 'portrait', hint: 'Portrait image, about 420 × 580 px (ratio 21:29).' },
      { key: 'bookTitleSmall', label: 'Designed cover – small line', def: 'Bhutan Journal of' },
      { key: 'bookTitle', label: 'Designed cover – title', def: 'Animal Science' },
    ],
  },
  {
    group: 'Footer', description: 'Text at the bottom of every public page.',
    fields: [
      { key: 'footerAbout', label: 'About text', type: 'textarea', def: 'Published by the National Livestock Research Centre, Department of Livestock, Ministry of Agriculture and Livestock, Royal Government of Bhutan.' },
      { key: 'copyrightHolder', label: 'Copyright holder', def: 'National Livestock Research Centre, Bhutan', hint: 'The current year is added automatically.' },
    ],
  },
];

export const SITE_FIELDS = SITE_SCHEMA.flatMap((g) => g.fields);
export const SITE_DEFAULTS = Object.fromEntries(SITE_FIELDS.map((f) => [f.key, f.def ?? '']));

const SiteCtx = createContext({ ...SITE_DEFAULTS, img: () => null, reload: () => {} });

export function SiteProvider({ children }) {
  const [values, setValues] = useState({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    api.get('/public/site').then((v) => { if (live) setValues(v || {}); }).catch(() => { /* keep defaults */ });
    return () => { live = false; };
  }, [tick]);
  const site = useMemo(() => {
    const merged = { ...SITE_DEFAULTS };
    for (const [k, v] of Object.entries(values)) if (typeof v === 'string' && v.trim()) merged[k] = v;
    return { ...merged, img: (k) => publicImage(merged[k] || null), reload: () => setTick((t) => t + 1) };
  }, [values]);
  return <SiteCtx.Provider value={site}>{children}</SiteCtx.Provider>;
}

export const useSite = () => useContext(SiteCtx);
