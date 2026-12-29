// Sidebar navigation. Only routes that exist in src/index.js are listed.
// Users, Suspected Bypass, Alarm and Gen logs had no pages yet; add them back here
// (and a <Route> in index.js) when those pages are built.

const sideData = [
   {
      section: 'Overview',
      items: [
         { name: 'Home',         path: '/dashboard',              icon: 'fas fa-th-large', end: true },
         { name: 'Consumption',  path: '/dashboard/consumptions', icon: 'fas fa-bolt' },
      ]
   },
   {
      section: 'Devices',
      items: [
         { name: 'Devices',       path: '/dashboard/devices',      icon: 'fas fa-microchip' },
         { name: 'Device Types',  path: '/dashboard/device_types', icon: 'fas fa-layer-group' },
         { name: 'Device Store',  path: '/dashboard/device_store', icon: 'fas fa-warehouse' },
         { name: 'SIM Cards',     path: '/dashboard/simcards',     icon: 'fas fa-sim-card' },
      ]
   },
   {
      section: 'Network',
      items: [
         { name: 'Merchants', path: '/dashboard/merchants', icon: 'fas fa-store' },
         { name: 'Blocks',    path: '/dashboard/blocks',    icon: 'fas fa-building' },
      ]
   }
];

// Flat list, used for the page title in the top bar.
export const allSideItems = sideData.flatMap((s) => s.items);

export default sideData;
