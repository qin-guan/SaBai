export type ChangelogCategory = 'feature' | 'improvement' | 'fix' | 'security' | 'platform'

export interface ChangelogEntry {
  title: string
  description: string
  category: ChangelogCategory
  prs?: number[]
}

export interface ChangelogDay {
  date: string
  label: string
  summary: string
  entries: ChangelogEntry[]
}

export const CHANGELOG_CATEGORY_META: Record<ChangelogCategory, {
  label: string
  variant: 'default' | 'secondary' | 'destructive' | 'outline'
  badgeClass?: string
}> = {
  feature: {
    label: 'Feature',
    variant: 'default',
  },
  improvement: {
    label: 'Improvement',
    variant: 'secondary',
  },
  fix: {
    label: 'Fix',
    variant: 'outline',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  },
  security: {
    label: 'Security',
    variant: 'destructive',
  },
  platform: {
    label: 'Platform',
    variant: 'outline',
  },
}

export const CHANGELOG_DAYS: ChangelogDay[] = [
  {
    date: '2026-11-16',
    label: 'November 16, 2026',
    summary: 'App updates on the sign-in page and PN filter for referrals',
    entries: [
      {
        title: 'App updates install on the sign-in page',
        description: 'The sign-in page now installs app updates, so every device runs the latest version.',
        category: 'fix',
        prs: [61],
      },
      {
        title: 'Filter referrals by PN',
        description: 'You can filter referral runs by Point Nurse (PN). The registration button now stays busy until the save finishes, so a patient isn\'t registered twice.',
        category: 'feature',
        prs: [59],
      },
    ],
  },
  {
    date: '2026-11-15',
    label: 'November 15, 2026',
    summary: 'PN referral bills and PN ledger',
    entries: [
      {
        title: 'New PN referral bills page',
        description: 'See all referral costs in one place, check what the clinic owes each PN and what each PN owes the clinic, and settle up in USD or KHR.',
        category: 'feature',
        prs: [55],
      },
      {
        title: 'A ledger for each PN',
        description: 'Each Point Nurse now has their own ledger, so balances and payments add up correctly.',
        category: 'improvement',
        prs: [57],
      },
      {
        title: 'Money entry fixed in the PN ledger',
        description: 'Amounts typed into the PN ledger dialogs now save correctly.',
        category: 'fix',
        prs: [58],
      },
    ],
  },
  {
    date: '2026-11-14',
    label: 'November 14, 2026',
    summary: 'Offline use, patient tags, HIPAA privacy and server upgrade',
    entries: [
      {
        title: 'Work offline',
        description: 'The app keeps working without internet and sends your changes when you\'re back online. Check progress in Settings > Sync.',
        category: 'feature',
        prs: [46, 52, 53],
      },
      {
        title: 'Patient tags',
        description: 'Add tags to patients and staff, create a new tag as you type, filter tables by several tags or statuses, and see tags in the patient list.',
        category: 'feature',
        prs: [45, 48, 50, 56],
      },
      {
        title: 'HIPAA privacy and consent',
        description: 'New pages for HIPAA access logs, patient consents and disclosures. You can record consent at registration. Other health systems can now read records using HL7 FHIR R4.',
        category: 'feature',
        prs: [40, 44, 54],
      },
      {
        title: 'Security fixes',
        description: 'Stricter checks on face scan consent and file uploads, plus fixes for saving changes offline.',
        category: 'security',
        prs: [53],
      },
      {
        title: 'Simpler referral form and vitals fix',
        description: 'Referrals now use one form with one Save button. Height entry in vitals works again, and station tables no longer show the patient filter twice.',
        category: 'improvement',
        prs: [42, 43, 47],
      },
      {
        title: 'Server upgraded to .NET 11',
        description: 'Behind-the-scenes server upgrade (.NET 11, EF Core 10.0.12, simpler Docker Compose setup). Nothing changes for volunteers.',
        category: 'platform',
        prs: [41, 49, 51],
      },
    ],
  },
  {
    date: '2026-11-13',
    label: 'November 13, 2026',
    summary: 'New referrals, consult PDFs and push notifications',
    entries: [
      {
        title: 'New referrals and the Point Nurse role',
        description: 'Referrals were rebuilt. Manage partner clinics and hospitals, use the new Point Nurse (PN) role, save a consult as a PDF, and open the consult a referral came from. Visit cards and phone layouts are also clearer.',
        category: 'feature',
        prs: [33, 35, 36, 37, 38, 39],
      },
      {
        title: 'Install the app and get notifications',
        description: 'Install the app on a device to get push notifications. Admins can send a message to every staff device from Settings > Notifications.',
        category: 'feature',
        prs: [31, 32],
      },
      {
        title: 'Audit log on phones',
        description: 'The audit log and other tables are now easier to read on phones.',
        category: 'fix',
        prs: [34],
      },
    ],
  },
  {
    date: '2026-11-12',
    label: 'November 12, 2026',
    summary: 'Referral outcomes',
    entries: [
      {
        title: 'Save referral outcomes',
        description: 'The server can now save and update the outcome of a referral.',
        category: 'feature',
        prs: [29],
      },
    ],
  },
  {
    date: '2026-11-11',
    label: 'November 11, 2026',
    summary: 'Khmer support, Esc to go back and dental images',
    entries: [
      {
        title: 'Khmer text and search',
        description: 'Khmer text and numbers now show correctly in the app and in consult PDFs, and you can search for patients in Khmer.',
        category: 'feature',
        prs: [27],
      },
      {
        title: 'Press Esc to go back',
        description: 'Esc takes you up one level, for example from a station form to its queue, or from a patient to the patient list.',
        category: 'improvement',
        prs: [26],
      },
      {
        title: 'Dental images stored as files',
        description: 'Dental images are now saved the same way as other patient files.',
        category: 'improvement',
        prs: [24],
      },
    ],
  },
  {
    date: '2026-11-10',
    label: 'November 10, 2026',
    summary: 'Simpler station queue',
    entries: [
      {
        title: 'Simpler station queue',
        description: 'The station queue is simpler, and open visits stay in the queue after midnight.',
        category: 'improvement',
        prs: [25],
      },
    ],
  },
]
