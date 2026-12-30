/**
 * Site-wide settings: contact details, external form links, navigation, and
 * the program areas. Change a value here and every page that shows it updates.
 */
import type { PROGRAM_AREAS } from './content.config';

/** The Zeffy donation campaign: the name at the end of its links. */
const zeffyCampaign = 'website-donation-form-8';

/** A Zeffy form: its page on Zeffy's site, and its plain embed, which the site shows in a dialog. */
export type ZeffyForm = { page: string; embed: string };

/** The Zeffy donation or ticketing form whose links end in `name`. */
export const zeffyForm = (type: 'donation-form' | 'ticketing', name: string): ZeffyForm => ({
  page: `https://www.zeffy.com/en-US/${type}/${name}`,
  embed: `https://www.zeffy.com/embed/${type}/${name}`,
});

export const site = {
  name: 'Sabeel Institute',
  tagline: 'Structured, in-person Islamic learning for women in Houston.',
  description:
    'Structured, in-person Islamic learning for women in Houston — from classes and gatherings to sustained study with women trained in the Islamic sciences.',
  email: 'info@oursabeel.com',
  /** For financial aid questions (Financial Aid page), and larger gifts and offers of space (Support page). */
  financeEmail: 'finance@oursabeel.com',
  location: 'Houston, Texas',
  taxId: '93-2752046',
  social: {
    facebook: 'https://www.facebook.com/sameerainstitute',
    instagram: 'https://www.instagram.com/sabeel_institute',
  },
  financialAidFormUrl: 'https://forms.gle/nNkof3zDuKPUzNkh7',
  /**
   * Google Calendar's copy of the calendar feed, by its calendar ID: the
   * calendar Google made when a Sabeel account subscribed to `/calendar.ics`
   * by its address. The calendar page's Google Calendar link adds this copy,
   * which Google's Android app accepts; the app adds no feed by its address.
   */
  googleCalendar: 'csg14d9psfrvgl26gklmlgn155kbaf7n@import.calendar.google.com',
  /**
   * Online giving through Zeffy. The Support page's Donate button opens the
   * campaign's form (`embed`) in a dialog, or its page on Zeffy's site
   * (`page`) without JavaScript. Donors choose the amount and how often to give
   * in Zeffy's form.
   */
  donation: zeffyForm('donation-form', zeffyCampaign),
  /**
   * The action URL of the Mailchimp embedded form for the newsletter
   * (https://<account>.<dc>.list-manage.com/subscribe/post?u=...&id=...&f_id=...),
   * copied from the form's embed code. The newsletter form submits to it; while
   * null, it opens a pre-filled email. The interest-list form always opens one.
   */
  mailingListAction:
    'https://sameerainstitute.us5.list-manage.com/subscribe/post?u=6a6627c0893dce014d27d385b&id=6e808d03f1&f_id=00cd47edf0' as string | null,
  /** How many programs the home page shows (see Home page in docs/guides/programs.md). Its cards sit three to a row. */
  homeProgramCount: 3,
} as const;

export type AreaId = (typeof PROGRAM_AREAS)[number];

/** Program areas: names, descriptions, and where each area lives. */
export const areas: Record<
  AreaId,
  {
    label: string;
    description: string;
    /** The area's page; null while it has none, which hides its card, links, and interest-list option. */
    href: string | null;
    icon: 'graduation-cap' | 'book-open' | 'leaf';
  }
> = {
  'hikam-foundations': {
    label: 'Hikam Foundations',
    description: 'A structured two-year grounding in the Islamic sciences for women.',
    href: '/hikam-foundations/',
    icon: 'graduation-cap',
  },
  'womens-learning': {
    label: 'Women’s Learning',
    description: 'Short courses, Qur’an gatherings, sacred seasons, and learning for everyday life.',
    href: '/programs/womens-learning/',
    icon: 'book-open',
  },
  'youth-children': {
    label: 'Youth & Children',
    description: 'Age-appropriate Islamic learning, mentorship, honest conversation, and purposeful activities.',
    href: '/programs/youth-children/',
    icon: 'leaf',
  },
};

/** A link in a menu; `icon` sets it apart, after a rule, with that icon. */
export type NavLink = { label: string; href: string; icon?: 'calendar' };

/**
 * `match` lists extra path prefixes that mark the item as the current section;
 * `menu` lists the links in its drop-down menu; `download` makes the item
 * download its file, saved under that name.
 */
export type NavItem = NavLink & { match?: string[]; menu?: NavLink[]; download?: string };

/** The program areas that have a page, for the Programs menu, which ends with the calendar. */
const areaLinks = Object.values(areas).flatMap((area) => (area.href ? [{ label: area.label, href: area.href }] : []));

export const mainNav: NavItem[] = [
  {
    label: 'Programs',
    href: '/programs/',
    match: ['/past-programs/', '/calendar/'],
    menu: [...areaLinks, { label: 'Calendar', href: '/calendar/', icon: 'calendar' }],
  },
  { label: 'Hikam Foundations', href: '/hikam-foundations/' },
  { label: 'About', href: '/about/' },
  { label: 'Teachers & Team', href: '/teachers-and-team/' },
  { label: '2026 Impact Report', href: '/impact-reports/2026.pdf', download: 'Sabeel-Institute-2026-Impact-Report.pdf' },
];

export const footerNav: { title: string; links: NavItem[] }[] = [
  {
    title: 'Explore',
    links: [
      { label: 'Programs', href: '/programs/' },
      { label: 'Hikam Foundations', href: '/hikam-foundations/' },
      { label: 'About', href: '/about/' },
      { label: 'Support Our Work', href: '/support/' },
    ],
  },
  {
    title: 'More',
    links: [
      { label: 'Teachers & Team', href: '/teachers-and-team/' },
      { label: 'Past Programs', href: '/past-programs/' },
      { label: 'Financial Aid', href: '/financial-aid/' },
      { label: 'Contact', href: '/contact/' },
    ],
  },
];
