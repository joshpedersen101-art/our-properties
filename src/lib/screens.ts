// Every screen, with the one line that says what it's for (like the notes at the top of each sheet tab).
export interface ScreenInfo {
  path: string;
  icon: string;
  title: string;
  line: string;
  group: 'Every month' | 'Taxes' | 'The home' | 'Planning' | 'Settings';
}

export const SCREENS: ScreenInfo[] = [
  { path: '/', icon: '📊', title: 'Dashboard', line: 'Pick a month: rent in, bills out, and who covers a shortfall.', group: 'Every month' },
  { path: '/expenses', icon: '🧾', title: 'Expense log', line: 'Add every purchase here. This is the only place you log spending.', group: 'Every month' },
  { path: '/rent', icon: '💵', title: 'Rent & bills', line: 'Type rent and bills once a month.', group: 'Every month' },
  { path: '/budget', icon: '🎯', title: 'Monthly budget', line: 'The spending goal per person, by month.', group: 'Every month' },
  { path: '/settle', icon: '🤝', title: 'Settle up', line: 'Running balance between you, and the payback log.', group: 'Every month' },
  { path: '/tax', icon: '🧮', title: 'Tax summary', line: 'Rental income and costs by Schedule E line, for your preparer.', group: 'Taxes' },
  { path: '/mileage', icon: '🚗', title: 'Mileage', line: 'Drives for the rental, at the IRS rate.', group: 'Taxes' },
  { path: '/personal', icon: '🔒', title: 'Personal taxes & investing', line: 'Your own returns, refunds, IRA and stocks. Private to you.', group: 'Taxes' },
  { path: '/invest', icon: '🔨', title: 'Home investment', line: 'Everything put into the house since you bought it.', group: 'The home' },
  { path: '/stats', icon: '📈', title: 'Home stats', line: 'Home value, loan balance and equity over time.', group: 'The home' },
  { path: '/projects', icon: '📋', title: 'Projects', line: 'Open projects first, then what you finished.', group: 'The home' },
  { path: '/contacts', icon: '📇', title: 'Plans, lessons & contacts', line: 'Trade contacts, the long-term plan and lessons learned.', group: 'The home' },
  { path: '/scenarios', icon: '⚖️', title: 'Cash-flow scenarios', line: 'Compare living situations side by side.', group: 'Planning' },
  { path: '/moveout', icon: '📦', title: 'Move-out plan', line: 'A what-if: pick who moves out and see each of your costs change.', group: 'Planning' },
  { path: '/deals', icon: '🔍', title: 'Deal analyzer', line: 'Run the numbers on houses you might buy.', group: 'Planning' },
  { path: '/setup', icon: '⚙️', title: 'Setup', line: 'Year, goal, owners, loan, categories and lists.', group: 'Settings' },
];
