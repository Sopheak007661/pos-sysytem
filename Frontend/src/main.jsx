import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
    AlertTriangle, BarChart3, BellRing, Building2, Calculator, Calendar, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Crown, Globe, History,
    Image, LayoutDashboard, Lock, LogOut, Menu, Package, Pencil, Percent, Phone, ReceiptText,
    ShieldCheck, ShoppingBag, Star, Store, Tags, Unlock, User, UserCheck, Users, Volume2, VolumeX, Wallet, X
} from 'lucide-react';
import { playAlertTestSound, playOnlineOrderAlertSound, stopOnlineOrderAlertSound, unlockAudio } from './utils/sound';
import AuthPage from './components/AuthPage';
import PosPage from './components/PosPage';
import UpgradePromptModal from './components/UpgradePromptModal';
import SoundSettingsPopover from './components/SoundSettingsPopover';
import BackgroundLayer from './components/BackgroundLayer';
import BackgroundSettingsPopover from './components/BackgroundSettingsPopover';
import UserAvatar from './components/UserAvatar';
import {
    applyBackgroundToDocument,
    clearBackgroundSettings,
    getBackgroundScopeKey,
    readBackgroundSettings,
    saveBackgroundSettings,
    saveDefaultBackgroundSettings
} from './utils/backgroundTemplates';
import { Logo, LanguageSwitch, CurrencySwitch, ThemeSwitch } from './components/common';
import Modals from './components/Modals';
import { api, getActiveShopId, getToken, setActiveShopId, setToken, setUpgradeRequiredHandler } from './services/api';
import { cafeDate } from './utils/cafeDate';
import PWAInstallButton from './components/PWAInstallButton';
import { applyAppBrandingToDocument, fetchAppBranding, normalizeAppBranding, readCachedAppBranding, writeCachedAppBranding } from './utils/appBranding';
import { isLateOnlineOrder } from './utils/onlineOrderStatus';
import { installErrorMonitor } from './utils/errorMonitor';
import ErrorMonitorBoundary from './components/ErrorMonitorBoundary';

const CategoriesPage = lazy(() => import('./components/CategoriesPage'));
const DashboardPage = lazy(() => import('./components/DashboardPage'));
const OrdersPage = lazy(() => import('./components/OrdersPage'));
const OnlinePage = lazy(() => import('./components/OnlinePage'));
const ProductsPage = lazy(() => import('./components/ProductsPage'));
const PromotionsPage = lazy(() => import('./components/PromotionsPage'));
const DigitalMenuPage = lazy(() => import('./components/DigitalMenuPage'));
const PublicOrderPage = lazy(() => import('./components/PublicOrderPage'));
const TenantMenuPage = lazy(() => import('./components/TenantMenuPage'));
const MenuHubPage = lazy(() => import('./components/MenuHubPage'));
const SuperAdminConsole = lazy(() => import('./components/SuperAdminConsole'));
const SuperAdminProfilePage = lazy(() => import('./components/SuperAdminProfilePage'));
const AdminProfilePage = lazy(() => import('./components/AdminProfilePage'));
const CashierProfilePage = lazy(() => import('./components/CashierProfilePage'));
const SlidesPage = lazy(() => import('./components/SlidesPage'));
const StockAlertsPage = lazy(() => import('./components/StockAlertsPage'));
const FinancePage = lazy(() => import('./components/FinancePage'));
const StaffManagementPage = lazy(() => import('./components/StaffManagementPage'));
const StaffAttendanceKioskPage = lazy(() => import('./components/StaffAttendanceKioskPage'));
const ReportsPage = lazy(() => import('./components/ReportsPage'));
const SavePointsPage = lazy(() => import('./components/SavePointsPage'));
const TaxPage = lazy(() => import('./components/TaxPage'));
const UsersPage = lazy(() => import('./components/UsersPage'));
const ShiftHistoryPage = lazy(() => import('./components/ShiftHistoryPage'));
const ErrorMonitorPage = lazy(() => import('./components/ErrorMonitorPage'));

if (typeof document !== 'undefined') {
    document.querySelectorAll('link[data-async-font="true"]').forEach((link) => {
        link.rel = 'stylesheet';
    });
}
if (typeof window !== 'undefined' && !window.__gooddayErrorMonitorState) {
    const state = { enabled: false, stop: null };
    state.stop = installErrorMonitor({
        isEnabled: () => state.enabled,
        send: payload => api.post('/error-monitor/browser', payload)
    });
    window.__gooddayErrorMonitorState = state;
    api.get('/error-monitor/config')
        .then(config => { state.enabled = Boolean(config?.enabled); })
        .catch(error => console.warn('Error monitor configuration is unavailable.', error));
}

function parseMenuHubRoute() {
    const params = new URLSearchParams(window.location.search);
    const hubMatch = window.location.pathname.match(/^\/menu-hub\/([a-z0-9-]+)\/?$/i);
    if (hubMatch) {
        return { slug: hubMatch[1].toLowerCase() };
    }
    const openMatch = window.location.pathname.match(/^\/m\/([a-z0-9-]+)\/open\/?$/i);
    if (openMatch) {
        return { slug: openMatch[1].toLowerCase() };
    }
    const queryHub = (params.get('hub') || '').trim().toLowerCase();
    if (/^[a-z0-9-]+$/.test(queryHub)) {
        return { slug: queryHub };
    }
    return null;
}

function parseTenantMenuRoute() {
    const params = new URLSearchParams(window.location.search);
    const tableCode = (params.get('table') || '').trim();
    const match = window.location.pathname.match(/^\/m\/([a-z0-9-]+)\/?$/i);
    if (match) {
        return { slug: match[1].toLowerCase(), tableCode };
    }
    const querySlug = (params.get('shop') || '').trim().toLowerCase();
    if (params.get('menu') === 'digital' && /^[a-z0-9-]+$/.test(querySlug)) {
        return { slug: querySlug, tableCode };
    }
    return null;
}

function parseAttendanceKioskRoute() {
    const match = window.location.pathname.match(/^\/attendance\/([a-z0-9-]+)\/?$/i);
    if (match) {
        return { slug: match[1].toLowerCase() };
    }
    return null;
}

function viewFromPathname(pathname) {
    const path = String(pathname || '/').replace(/\/+$/, '') || '/';
    if (path === '/super-admin') return 'super-admin';
    if (path === '/super-admin/error-monitor') return 'error-monitor';
    if (path === '/super-admin/profile') return 'super-admin-profile';
    if (path === '/admin/profile') return 'admin-profile';
    if (path === '/admin/users') return 'users';
    if (path === '/staff') return 'staff';
    if (path === '/finance') return 'finance';
    if (path === '/cashier/profile') return 'cashier-profile';
    return null;
}

function pathnameForView(view) {
    if (view === 'super-admin') return '/super-admin';
    if (view === 'error-monitor') return '/super-admin/error-monitor';
    if (view === 'super-admin-profile') return '/super-admin/profile';
    if (view === 'admin-profile') return '/admin/profile';
    if (view === 'users') return '/admin/users';
    if (view === 'staff') return '/staff';
    if (view === 'finance') return '/finance';
    if (view === 'cashier-profile') return '/cashier/profile';
    return null;
}

const STORAGE = {
    users: 'goodday.users',
    products: 'goodday.products',
    orders: 'goodday.orders',
    shifts: 'goodday.shifts',
    openShift: 'goodday.openShift',
    settings: 'goodday.settings',
    currentUser: 'goodday.currentUser',
    language: 'goodday.language',
    currency: 'goodday.currency',
    theme: 'goodday.theme.v2',
    sidebarExpanded: 'goodday.sidebarExpanded',
    onlineSound: 'goodday.onlineSound'
};

const starterProducts = [
    { id: 'coffee-01', name: 'Honey oat latte', category: 'Coffee', description: 'Espresso, oat milk & honey', price: 4.8, available: true, image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=85' },
    { id: 'coffee-02', name: 'Iced vanilla cloud', category: 'Coffee', description: 'Cool, creamy, made with love', price: 5.2, available: true, image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=800&q=85' },
    { id: 'coffee-03', name: 'Flat white', category: 'Coffee', description: 'A little coffee, a lot of care', price: 3.9, available: true, image: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=85' },
    { id: 'tea-01', name: 'Matcha slow-down', category: 'Tea', description: 'Ceremonial matcha & oat milk', price: 5.4, available: true, image: 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=800&q=85' },
    { id: 'tea-02', name: 'Peach garden tea', category: 'Tea', description: 'Black tea with real peach', price: 4.2, available: true, image: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=800&q=85' },
    { id: 'bakery-01', name: 'Butter croissant', category: 'Bakery', description: 'Flaky layers, baked this morning', price: 3.5, available: true, image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=85' },
    { id: 'bakery-02', name: 'Berry cream toast', category: 'Bakery', description: 'Sourdough, berries & soft cream', price: 6.5, available: true, image: 'https://images.unsplash.com/photo-1484723091739-30a097e8f929?auto=format&fit=crop&w=800&q=85' },
    { id: 'treat-01', name: 'Little lemon cake', category: 'Treats', description: 'Bright, soft & just sweet enough', price: 4.4, available: true, image: 'https://images.unsplash.com/photo-1464305795204-6f5bbfc7fb81?auto=format&fit=crop&w=800&q=85' },
    { id: 'cold-01', name: 'Strawberry lemonade', category: 'Cold drinks', description: 'Fresh strawberries & lemon', price: 4.6, available: true, image: 'https://images.unsplash.com/photo-1513558161293-cdaf765edfd7?auto=format&fit=crop&w=800&q=85' }
];
const khmerWeekdays = ['អាទិត្យ', 'ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
const khmerShortWeekdays = ['អាទិ', 'ចន្ទ', 'អង្គ', 'ពុធ', 'ព្រហ', 'សុក្រ', 'សៅរ៍'];

const km = {
    'A LITTLE JOY, EVERY DAY': 'រីករាយតិចតួច រាល់ថ្ងៃ',
    'Make room': 'ទុកកន្លែង',
    'for a good day.': 'សម្រាប់ថ្ងៃល្អ',
    'A calm, simple workspace for the people who make your cafe special.': 'កន្លែងធ្វើការដ៏ស្ងប់ស្ងាត់ និងសាមញ្ញសម្រាប់អ្នកដែលធ្វើឱ្យហាងកាហ្វេរបស់អ្នកពិសេស។',
    'Thoughtfully made for independent cafes.': 'រចនាឡើងដោយយកចិត្តទុកដាក់សម្រាប់ហាងកាហ្វេឯករាជ្យ។',
    'WELCOME BACK': 'សូមស្វាគមន៍ត្រឡប់មកវិញ',
    'Sign in to your cafe': 'ចូលទៅកាន់ហាងកាហ្វេរបស់អ្នក',
    'Use your local demo account to get started.': 'ប្រើគណនីសាកល្បងនៅលើកម្មវិធីរុករកនេះដើម្បីចាប់ផ្តើម។',
    'Prototype mode': 'របៀបសាកល្បង',
    'Accounts are stored securely on the cafe server. Do not use real customer data in this demo.': 'គណនីត្រូវបានរក្សាទុកដោយសុវត្ថិភាពនៅលើម៉ាស៊ីនមេហាងកាហ្វេ។ កុំប្រើទិន្នន័យអតិថិជនពិតក្នុងការសាកល្បងនេះ។',
    'Email address': 'អាសយដ្ឋានអ៊ីមែល',
    Password: 'ពាក្យសម្ងាត់',
    'Sign in': 'ចូលគណនី',
    'Signing in...': 'កំពុងចូលគណនី...',
    'Too many sign-in attempts. Please wait one minute before trying again.': 'ការព្យាយាមចូលច្រើនពេក។ សូមរង់ចាំមួយនាទី រួចព្យាយាមម្ដងទៀត។',
    'Cashier accounts are created by your cafe manager.': 'គណនីអ្នកគិតលុយត្រូវបានបង្កើតដោយអ្នកគ្រប់គ្រងហាងកាហ្វេ។',
    'Demo manager': 'អ្នកគ្រប់គ្រងសាកល្បង',
    Use: 'ប្រើប្រាស់',
    'Log out': 'ចាកចេញ',
    'Open menu': 'បើកម៉ឺនុយ',
    Language: 'ភាសា',
    'Main navigation': 'ការរុករកសំខាន់',
    'Expand navigation': 'ពង្រីកម៉ឺនុយ',
    'Collapse navigation': 'បង្រួមម៉ឺនុយ',
    'Order a little happiness': 'បញ្ជាទិញភាពរីករាយតិចតួច',
    'FRESH FROM OUR CAFE': 'ថ្មីៗពីហាងកាហ្វេរបស់យើង',
    'Your favorites, delivered to the counter.': 'មុខម្ហូបដែលអ្នកចូលចិត្ត នឹងត្រូវរៀបចំនៅកន្លែងទទួល។',
    "Choose your treats and leave your name. We'll confirm the order with you.": 'ជ្រើសរើសមុខម្ហូប និងបញ្ចូលឈ្មោះរបស់អ្នក។ យើងនឹងបញ្ជាក់ការបញ្ជាទិញជាមួយអ្នក។',
    'Your name': 'ឈ្មោះរបស់អ្នក',
    'Phone or contact': 'លេខទូរស័ព្ទ ឬព័ត៌មានទំនាក់ទំនង',
    'Name for the order': 'ឈ្មោះសម្រាប់ការបញ្ជាទិញ',
    'How can we reach you?': 'តើយើងអាចទាក់ទងអ្នកដោយរបៀបណា?',
    'Choose something from the menu': 'ជ្រើសរើសមុខម្ហូបពីម៉ឺនុយ',
    'Your order will show up here.': 'ការបញ្ជាទិញរបស់អ្នកនឹងបង្ហាញនៅទីនេះ។',
    'Clear all': 'សម្អាតទាំងអស់',
    'Place online order': 'បញ្ជាទិញតាមអនឡាញ',
    'Pay at the cafe when you pick up your order.': 'បង់ប្រាក់នៅហាងកាហ្វេពេលមកយកការបញ្ជាទិញ។',
    'ORDER RECEIVED': 'បានទទួលការបញ្ជាទិញ',
    'ORDER ANALYTICS': 'ការវិភាគការបញ្ជាទិញ',
    'At a glance': 'ទិដ្ឋភាពទូទៅ',
    Promotions: 'ប្រូម៉ូសិន',
    'Promotions.': 'ប្រូម៉ូសិន។',
    'SPECIAL OFFERS': 'ការផ្តល់ជូនពិសេស',
    'Promotion details': 'ព័ត៌មានលម្អិតប្រូម៉ូសិន',
    'Create promotion': 'បង្កើតប្រូម៉ូសិន',
    'Edit promotion': 'កែប្រែប្រូម៉ូសិន',
    'Delete promotion': 'លុបប្រូម៉ូសិន',
    'Promotion name': 'ឈ្មោះប្រូម៉ូសិន',
    'Discount percentage': 'ភាគរយបញ្ចុះតម្លៃ',
    'Promotion is active': 'ប្រូម៉ូសិនកំពុងដំណើរការ',
    'Choose products': 'ជ្រើសរើសផលិតផល',
    selected: 'បានជ្រើសរើស',
    'Create product discounts for a special day, season, or event.': 'បង្កើតការបញ្ចុះតម្លៃផលិតផលសម្រាប់ថ្ងៃ រដូវកាល ឬព្រឹត្តិការណ៍ពិសេស។',
    'Active promotions apply immediately and continue until disabled. Each product can have only one active promotion.': 'ប្រូម៉ូសិននឹងចាប់ផ្តើមភ្លាមៗ រហូតដល់បិទ។ ផលិតផលមួយអាចមានប្រូម៉ូសិនសកម្មតែមួយប៉ុណ្ណោះ។',
    'For example: Khmer New Year': 'ឧទាហរណ៍៖ បុណ្យចូលឆ្នាំខ្មែរ',
    'Select at least one product.': 'សូមជ្រើសរើសផលិតផលយ៉ាងតិចមួយ។',
    'Promotion saved.': 'បានរក្សាទុកប្រូម៉ូសិន។',
    'Promotion disabled.': 'បានបិទប្រូម៉ូសិន។',
    'Promotion activated.': 'បានបើកប្រូម៉ូសិន។',
    'Promotion deleted.': 'បានលុបប្រូម៉ូសិន។',
    'A selected product is already in another active promotion.': 'ផលិតផលដែលបានជ្រើសរើសមានប្រូម៉ូសិនសកម្មផ្សេងរួចហើយ។',
    'No products match this search.': 'រកមិនឃើញផលិតផលដែលត្រូវនឹងការស្វែងរកនេះទេ។',
    'No promotions match this search.': 'រកមិនឃើញប្រូម៉ូសិនដែលត្រូវនឹងការស្វែងរកនេះទេ។',
    'No promotions yet. Create one for your next special event.': 'មិនទាន់មានប្រូម៉ូសិនទេ។ បង្កើតមួយសម្រាប់ព្រឹត្តិការណ៍ពិសេសបន្ទាប់។',
    'Each product can have only one active promotion.': 'ផលិតផលមួយអាចមានប្រូម៉ូសិនសកម្មតែមួយប៉ុណ្ណោះ។',
    'Delete this promotion?': 'តើអ្នកចង់លុបប្រូម៉ូសិននេះមែនទេ?',
    'Search promotions...': 'ស្វែងរកប្រូម៉ូសិន...',
    'PROMOTION': 'ប្រូម៉ូសិន',
    'DISCOUNT': 'ការបញ្ចុះតម្លៃ',
    'PRODUCTS': 'ផលិតផល',
    'Promotion': 'ប្រូម៉ូសិន',
    'Original price': 'តម្លៃដើម',
    'Price (USD)': 'តម្លៃ (ដុល្លារអាមេរិក)',
    'Save promotion': 'រក្សាទុកប្រូម៉ូសិន',
    'promotion': 'ប្រូម៉ូសិន',
    promotions: 'ប្រូម៉ូសិន',
    OFF: 'បញ្ចុះ',
    Unavailable: 'មិនមានលក់',
    'has been sent to the cafe.': 'ត្រូវបានផ្ញើទៅហាងកាហ្វេហើយ។',
    'Message the cafe on Telegram': 'ផ្ញើសារទៅហាងកាហ្វេតាម Telegram',
    'Open our Telegram bot': 'បើក Telegram bot របស់យើង',
    'Redirecting to our Telegram bot...': 'កំពុងបញ្ជូនទៅកាន់ Telegram bot របស់យើង...',
    'Opens our Telegram bot directly without selecting a chat.': 'បើក Telegram bot របស់យើងដោយផ្ទាល់ ដោយមិនចាំបាច់ជ្រើសរើស chat ឡើយ។',
    'Tap below to open our Telegram bot and receive your invoice.': 'ចុចខាងក្រោមដើម្បីបើក Telegram bot របស់យើង និងទទួលវិក្កយបត្ររបស់អ្នក។',
    'Opens your Telegram bot directly without selecting a chat or copying text.': 'បើក Telegram bot របស់អ្នកដោយផ្ទាល់ ដោយមិនចាំបាច់ជ្រើសរើស chat ឬចម្លងអត្ថបទឡើយ។',
    'Copy order details': 'ចម្លងព័ត៌មានបញ្ជាទិញ',
    'Order details copied.': 'បានចម្លងព័ត៌មានបញ្ជាទិញហើយ។',
    'Telegram bot username is not configured yet.': 'មិនទាន់បានកំណត់ឈ្មោះ Telegram bot នៅឡើយទេ។',
    'Opens your Telegram bot directly without selecting a chat. Order details are copied for easy pasting.': 'បើក Telegram bot របស់អ្នកដោយផ្ទាល់ ដោយមិនចាំបាច់ជ្រើសរើស chat ឡើយ។ ព័ត៌មានបញ្ជាទិញត្រូវបានចម្លងរួចរាល់សម្រាប់ paste។',
    'View invoice': 'មើលវិក្កយបត្រ',
    'Your past orders': 'ការបញ្ជាទិញមុនៗរបស់អ្នក',
    'No orders yet': 'មិនទាន់មានការបញ្ជាទិញនៅឡើយទេ',
    'Orders placed on this device will appear here.': 'ការបញ្ជាទិញដែលបានដាក់នៅលើឧបករណ៍នេះនឹងបង្ហាញនៅទីនេះ។',
    'Clear history': 'សម្អាតប្រវត្តិ',
    'Order history cleared.': 'បានសម្អាតប្រវត្តិការបញ្ជាទិញហើយ។',
    'Order invoice': 'វិក្កយបត្របញ្ជាទិញ',
    'Place another order': 'បញ្ជាទិញម្តងទៀត',
    WORKSPACE: 'កន្លែងធ្វើការ',
    Dashboard: 'ផ្ទាំងគ្រប់គ្រង',
    'Point of sale': 'ចំណុចលក់',
    'Order history': 'ប្រវត្តិការបញ្ជាទិញ',
    Products: 'ផលិតផល',
    'Cashier accounts': 'គណនីអ្នកគិតលុយ',
    Reports: 'របាយការណ៍',
    Orders: 'ការបញ្ជាទិញ',
    Menu: 'ម៉ឺនុយ',
    'Close menu': 'បិទម៉ឺនុយ',
    Console: 'គ្រប់គ្រង',
    Profile: 'ប្រវត្តិរូប',
    'Online orders': 'អនឡាញ',
    'Sales & history': 'លក់ និងប្រវត្តិ',
    'Menu management': 'គ្រប់គ្រងម៉ឺនុយ',
    'Team & settings': 'ក្រុមការងារ និងការកំណត់',
    'Shift is open': 'វេនកំពុងបើក',
    'Shift is closed': 'វេនបានបិទ',
    'Open a shift to take orders': 'បើកវេនដើម្បីទទួលការបញ្ជាទិញ',
    'Close shift': 'បិទវេន',
    'Open shift': 'បើកវេន',
    'YOUR CAFE AT A GLANCE': 'ទិដ្ឋភាពទូទៅនៃហាងកាហ្វេ',
    'Here is how the cafe is doing today.': 'នេះជាស្ថានភាពហាងកាហ្វេរបស់អ្នកនៅថ្ងៃនេះ។',
    "TODAY'S SALES": 'ការលក់ថ្ងៃនេះ',
    'ORDERS TODAY': 'ការបញ្ជាទិញថ្ងៃនេះ',
    'TOTAL ORDERS': 'ការបញ្ជាទិញសរុប',
    'TOTAL SALES': 'ការលក់សរុប',
    'AVERAGE ORDER': 'ការបញ្ជាទិញជាមធ្យម',
    'NEW ONLINE ORDERS': 'ការបញ្ជាទិញអនឡាញថ្មី',
    orders: 'ការបញ្ជាទិញ',
    'Sales over the last 7 days': 'ការលក់ក្នុងរយៈពេល 7 ថ្ងៃចុងក្រោយ',
    'Best sellers': 'មុខលក់ដាច់ជាងគេ',
    sold: 'បានលក់',
    'YOUR COUNTER, YOUR WAY': 'កន្លែងទទួលការបញ្ជាទិញតាមរបៀបរបស់អ្នក',
    "Make someone's day.": 'ធ្វើឱ្យថ្ងៃរបស់នរណាម្នាក់កាន់តែរីករាយ។',
    'Choose a little something lovely from the menu.': 'ជ្រើសរើសមុខម្ហូបដ៏ឆ្ងាញ់ពីម៉ឺនុយ។',
    'Find your favorite...': 'ស្វែងរកមុខម្ហូបដែលអ្នកចូលចិត្ត...',
    'Scan product QR': 'ស្កេន QR ផលិតផល',
    'Scan products one by one. The scanner stays open until you close it.': 'ស្កេនផលិតផលម្តងមួយៗ។ ម៉ាស៊ីនស្កេននឹងបើករហូតដល់អ្នកបិទវា។',
    'Camera access requires HTTPS or localhost.': 'ការប្រើកាមេរ៉ាត្រូវការការតភ្ជាប់ HTTPS ឬ localhost។',
    'Unable to connect to the cafe server. Check your internet connection and try again.': 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេហាងកាហ្វេបានទេ។ សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត រួចព្យាយាមម្តងទៀត។',
    'The request timed out. Check whether it completed before trying again.': 'សំណើចំណាយពេលយូរពេក។ សូមពិនិត្យថាវាបានបញ្ចប់ឬនៅ មុនពេលព្យាយាមម្តងទៀត។',
    'Processing order...': 'កំពុងដំណើរការការបញ្ជាទិញ...',
    'Please wait for the order to finish before changing the cart.': 'សូមរង់ចាំឱ្យការបញ្ជាទិញបញ្ចប់ មុនពេលកែប្រែកន្ត្រក។',
    'Scan barcode': 'ស្កេនបាកូដ',
    'Scan product barcode': 'ស្កេនបាកូដផលិតផល',
    'Point the camera at the product barcode. It will fill the barcode field automatically.': 'តម្រង់កាមេរ៉ាទៅបាកូដផលិតផល។ វានឹងបំពេញប្រអប់បាកូដដោយស្វ័យប្រវត្តិ។',
    'Scan a product EAN-13 or UPC-A barcode, or leave blank to generate one.': 'ស្កេនបាកូដ EAN-13 ឬ UPC-A របស់ផលិតផល ឬទុកចន្លោះទទេដើម្បីបង្កើតបាកូដដោយស្វ័យប្រវត្តិ។',
    'Keep the barcode flat, in focus, and inside the scan box.': 'ដាក់បាកូដឱ្យរាប ច្បាស់ និងនៅក្នុងប្រអប់ស្កេន។',
    'Scan mode': 'របៀបស្កេន',
    Auto: 'ស្វ័យប្រវត្តិ',
    Horizontal: 'ផ្តេក',
    Vertical: 'បញ្ឈរ',
    Flash: 'ភ្លើងពិល',
    'Flash Off': 'បិទភ្លើង',
    Zoom: 'ពង្រីក',
    Camera: 'កាមេរ៉ា',
    'Select camera': 'ជ្រើសកាមេរ៉ា',
    'Starting camera...': 'កំពុងបើកកាមេរ៉ា...',
    'Put only the barcode inside the box.': 'ដាក់តែបាកូដប៉ុណ្ណោះនៅក្នុងប្រអប់ស្កេន។',
    'Line up the vertical barcode inside the tall box.': 'តម្រង់បាកូដបញ្ឈរនៅក្នុងប្រអប់ខ្ពស់។',
    'Center only the QR code inside the square box.': 'ដាក់តែកូដ QR ប៉ុណ្ណោះនៅកណ្តាលប្រអប់ការ៉េ។',
    'Point anywhere at the barcode or QR code — it zooms and catches automatically.': 'តម្រង់ទៅបាកូដ ឬ QR កូដកន្លែងណាក៏បាន — វាពង្រីក និងចាប់យកដោយស្វ័យប្រវត្តិ។',
    'Auto Zoom': 'ពង្រីកស្វ័យប្រវត្តិ',
    'Auto zooming...': 'កំពុងពង្រីកស្វ័យប្រវត្តិ...',
    'Locked!': 'ចាប់បានហើយ!',
    'Unable to start the camera scanner.': 'មិនអាចបើកកាមេរ៉ាស្កេនបានទេ។',
    'Reload camera': 'ផ្ទុកកាមេរ៉ាឡើងវិញ',
    'Camera stopped. Tap reload to try again.': 'កាមេរ៉ាបានបញ្ឈប់។ សូមចុចផ្ទុកឡើងវិញ។',
    'Or type barcode number': 'ឬវាយលេខបាកូដ',
    'Or type card code': 'ឬវាយលេខកូដកាត',
    'Type barcode number': 'វាយលេខបាកូដ',
    'Type 12 or 13 digit barcode': 'វាយលេខបាកូដ 12 ឬ 13 ខ្ទង់',
    'Type card code (e.g. GD-1001)': 'វាយកូដកាត (ឧ. GD-1001)',
    'Enter a 12-digit UPC-A or 13-digit EAN-13 barcode number.': 'សូមវាយលេខបាកូដ UPC-A 12 ខ្ទង់ ឬ EAN-13 13 ខ្ទង់។',
    FROM: 'ចាប់ពីថ្ងៃ',
    TO: 'ដល់ថ្ងៃ',
    Today: 'ថ្ងៃនេះ',
    '7 Days': '7 ថ្ងៃ',
    'This Month': 'ខែនេះ',
    'Quick date range': 'ជ្រើសរើសរយៈពេលរហ័ស',
    'Sales summary': 'សង្ខេបការលក់',
    'SALES SUMMARY': 'សង្ខេបការលក់',
    shifts: 'វេន',
    'items sold': 'ទំនិញបានលក់',
    'No shifts found for this period.': 'រកមិនឃើញវេនសម្រាប់រយៈពេលនេះទេ។',
    'No invoices found for this period.': 'រកមិនឃើញវិក្កយបត្រសម្រាប់រយៈពេលនេះទេ។',
    'No product sales found for this period.': 'រកមិនឃើញការលក់ផលិតផលសម្រាប់រយៈពេលនេះទេ។',
    'This barcode format is not supported. Use EAN-13 or UPC-A.': 'មិនគាំទ្រទម្រង់បាកូដនេះទេ។ សូមប្រើ EAN-13 ឬ UPC-A។',
    'Barcode captured': 'បានស្កេនបាកូដរួចរាល់',
    'The barcode is ready in the product form.': 'បាកូដត្រូវបានបញ្ចូលក្នុងទម្រង់ផលិតផលរួចហើយ។',
    'Close success message': 'បិទសារជោគជ័យ',
    'This is not a Goodday product QR code.': 'នេះមិនមែនជា QR ផលិតផលរបស់ Goodday ទេ។',
    'Product not found or unavailable.': 'រកមិនឃើញផលិតផល ឬផលិតផលមិនមានលក់ទេ។',
    'Product added to cart.': 'បានបន្ថែមផលិតផលទៅកន្ត្រក។',
    'Scan sound is not supported in this browser.': 'កម្មវិធីរុករកនេះមិនគាំទ្រសំឡេងពេលស្កេនទេ។',
    'Unable to start the QR scanner.': 'មិនអាចចាប់ផ្តើមម៉ាស៊ីនស្កេន QR បានទេ។',
    'Unable to stop the QR scanner.': 'មិនអាចបិទម៉ាស៊ីនស្កេន QR បានទេ។',
    'Search products': 'ស្វែងរកផលិតផល',
    Everything: 'ទាំងអស់',
    'Sold out': 'អស់ពីស្តុក',
    'Nothing brewing here': 'មិនមានអ្វីនៅទីនេះទេ',
    'Try a different search or category.': 'សាកល្បងស្វែងរកពាក្យ ឬប្រភេទផ្សេង។',
    'Today, made yours': 'ថ្ងៃនេះ ជាជម្រើសរបស់អ្នក',
    'Customer name': 'ឈ្មោះអតិថិជន',
    OPTIONAL: 'មិនចាំបាច់បញ្ចូលក៏បាន',
    Subtotal: 'សរុបរង',
    Tax: 'ពន្ធ',
    'Manage tax': 'គ្រប់គ្រងពន្ធ និងរូបិយប័ណ្ណ',
    'Set the tax rate applied to new and edited orders.': 'កំណត់អត្រាពន្ធសម្រាប់ការបញ្ជាទិញថ្មី និងការកែប្រែ។',
    'TAX RATE': 'អត្រាពន្ធ',
    'Sales tax': 'ពន្ធលើការលក់',
    'Tax rate': 'អត្រាពន្ធ',
    'Save tax rate': 'រក្សាទុកអត្រាពន្ធ',
    CURRENCY: 'រូបិយប័ណ្ណ',
    'USD to KHR exchange rate': 'អត្រាប្តូរប្រាក់ ដុល្លារអាមេរិក ទៅរៀល',
    'Set how many Khmer riel equal one US dollar. This rate controls KHR price displays.': 'កំណត់ចំនួនរៀលសម្រាប់មួយដុល្លារអាមេរិក។ អត្រានេះប្រើសម្រាប់បង្ហាញតម្លៃជារៀល។',
    'Tax and currency settings': 'គ្រប់គ្រងពន្ធ និងរូបិយប័ណ្ណ',
    'Manage sales tax and the USD to KHR display rate.': 'គ្រប់គ្រងពន្ធលើការលក់ និងអត្រាបង្ហាញប្រាក់ដុល្លារជារៀល។',
    'KHR per 1 USD': 'រៀលក្នុង ១ ដុល្លារអាមេរិក',
    'Save exchange rate': 'រក្សាទុកអត្រាប្តូរប្រាក់',
    'KHR display uses the current exchange rate.': 'តម្លៃជារៀលប្រើអត្រាប្តូរប្រាក់បច្ចុប្បន្ន។',
    'Switch to light mode': 'ប្តូរទៅមុខងារភ្លឺ',
    'Switch to dark mode': 'ប្តូរទៅមុខងារខ្មៅ',
    Currency: 'រូបិយប័ណ្ណ',
    Total: 'សរុប',
    'Payment method': 'វិធីបង់ប្រាក់',
    Cash: 'សាច់ប្រាក់',
    Card: 'កាត',
    'QR payment': 'បង់ប្រាក់តាម QR',
    'Complete order': 'បញ្ចប់ការបញ្ជាទិញ',
    'View cart': 'មើលការបញ្ជាទិញ',
    'Your order': 'ការបញ្ជាទិញរបស់អ្នក',
    'Close cart': 'បិទកន្ត្រក',
    'YOUR TEAM': 'ក្រុមការងាររបស់អ្នក',
    'ORGANIZE YOUR MENU': 'រៀបចំម៉ឺនុយរបស់អ្នក',
    'Manage categories.': 'គ្រប់គ្រងប្រភេទ។',
    'Create categories and add an image to keep your menu organized.': 'បង្កើតប្រភេទ និងបន្ថែមរូបភាពដើម្បីរៀបចំម៉ឺនុយរបស់អ្នក។',
    'MENU ORGANIZATION': 'ការរៀបចំម៉ឺនុយ',
    Categories: 'ប្រភេទ',
    'Add category': 'បន្ថែមប្រភេទ',
    'Edit category': 'កែប្រែប្រភេទ',
    'Category name': 'ឈ្មោះប្រភេទ',
    'Category image': 'រូបភាពប្រភេទ',
    'Or image URL': 'ឬតំណរូបភាព',
    'Save category': 'រក្សាទុកប្រភេទ',
    'Category created.': 'បានបង្កើតប្រភេទ។',
    'Category updated.': 'បានកែប្រែប្រភេទ។',
    'Category deleted.': 'បានលុបប្រភេទ។',
    'Delete category': 'លុបប្រភេទ',
    'No categories yet. Add a category before creating products.': 'មិនទាន់មានប្រភេទទេ។ សូមបន្ថែមប្រភេទមុនបង្កើតផលិតផល។',
    'Create a category before adding products.': 'សូមបង្កើតប្រភេទមុនពេលបន្ថែមផលិតផល។',
    'Select a category': 'ជ្រើសរើសប្រភេទ',
    'Move or remove products from this category before deleting it.': 'សូមផ្លាស់ទី ឬលុបផលិតផលពីប្រភេទនេះមុនពេលលុបប្រភេទ។',
    'People make the place.': 'មនុស្សធ្វើឱ្យកន្លែងនេះមានភាពពិសេស។',
    'Create cashier accounts and manage who can sign in.': 'បង្កើតគណនីអ្នកគិតលុយ និងគ្រប់គ្រងអ្នកដែលអាចចូលបាន។',
    'Add cashier': 'បន្ថែមអ្នកគិតលុយ',
    'Demo accounts': 'គណនីសាកល្បង',
    'TEAM MEMBER': 'សមាជិកក្រុម',
    'EMAIL / LOGIN': 'អ៊ីមែល / ឈ្មោះចូល',
    STATUS: 'ស្ថានភាព',
    Cashier: 'អ្នកគិតលុយ',
    Disabled: 'បានបិទ',
    Active: 'កំពុងដំណើរការ',
    'THE GOOD STUFF': 'មុខម្ហូបពិសេស',
    'Your menu, your magic.': 'ម៉ឺនុយរបស់អ្នក ភាពច្នៃប្រឌិតរបស់អ្នក។',
    'Add, edit, or pause a product whenever you need.': 'បន្ថែម កែប្រែ ឬផ្អាកផលិតផលតាមតម្រូវការ។',
    'Add product': 'បន្ថែមផលិតផល',
    'PRODUCT QR CODE': 'QR កូដផលិតផល',
    'Manage QR code': 'គ្រប់គ្រង QR កូដ',
    'QR code': 'QR កូដ',
    'Print QR': 'បោះពុម្ព QR',
    'Download QR': 'ទាញយក QR',
    'This QR code identifies the product for quick POS scanning.': 'QR កូដនេះកំណត់អត្តសញ្ញាណផលិតផលសម្រាប់ស្កេននៅ POS បានរហ័ស។',
    'TOTAL PRODUCTS': 'ផលិតផលសរុប',
    AVAILABLE: 'មានលក់',
    'SOLD OUT': 'អស់ពីស្តុក',
    'All menu products': 'ផលិតផលទាំងអស់ក្នុងម៉ឺនុយ',
    'Can be sold': 'អាចលក់បាន',
    'Unavailable to order': 'មិនអាចបញ្ជាទិញបាន',
    'Availability breakdown': 'ស្ថិតិភាពមានលក់',
    'Share of products in the menu': 'សមាមាត្រផលិតផលក្នុងម៉ឺនុយ',
    'Products by category': 'ផលិតផលតាមប្រភេទ',
    'Filter availability': 'ត្រងតាមភាពមានលក់',
    'Filter category': 'ត្រងតាមប្រភេទ',
    'All categories': 'គ្រប់ប្រភេទ',
    'Print category report': 'បោះពុម្ពរបាយការណ៍តាមប្រភេទ',
    'Preparing print...': 'កំពុងរៀបចំបោះពុម្ព...',
    'Choose an existing category or type a new one.': 'ជ្រើសរើសប្រភេទដែលមាន ឬបញ្ចូលប្រភេទថ្មី។',
    'All products': 'ផលិតផលទាំងអស់',
    products: 'ផលិតផល',
    'No products match the selected filters.': 'មិនមានផលិតផលត្រូវនឹងលក្ខខណ្ឌតម្រងទេ។',
    'Search products...': 'ស្វែងរកផលិតផល...',
    PRODUCT: 'ផលិតផល',
    CATEGORY: 'ប្រភេទ',
    PRICE: 'តម្លៃ',
    AVAILABILITY: 'ស្ថានភាពមានលក់',
    Available: 'មានលក់',
    "How's business?": 'អាជីវកម្មដំណើរការយ៉ាងដូចម្តេច?',
    'Your sales, made easy to understand.': 'មើលការលក់របស់អ្នកយ៉ាងងាយស្រួល។',
    'REPORT DATE': 'កាលបរិច្ឆេទរបាយការណ៍',
    Invoice: 'វិក្កយបត្រ',
    Customer: 'អតិថិជន',
    Category: 'ប្រភេទ',
    Price: 'តម្លៃ',
    'GROSS SALES': 'ការលក់សរុប',
    ORDERS: 'ការបញ្ជាទិញ',
    'CASH SALES': 'ការលក់ជាសាច់ប្រាក់',
    'CARD & QR': 'កាត និង QR',
    'Card & QR': 'កាត និង QR',
    'Recent orders': 'ការបញ្ជាទិញថ្មីៗ',
    'All orders': 'ការបញ្ជាទិញទាំងអស់',
    INVOICE: 'វិក្កយបត្រ',
    TIME: 'ម៉ោង',
    CUSTOMER: 'អតិថិជន',
    'CUSTOMER FAVORITES': 'មុខម្ហូបដែលអតិថិជនចូលចិត្ត',
    'Top sellers': 'មុខលក់ដាច់ជាងគេ',
    'Order history.': 'ប្រវត្តិការបញ្ជាទិញ។',
    'All the good things that have gone out the door.': 'មុខម្ហូបទាំងអស់ដែលបានលក់ចេញ។',
    "Only today's orders are shown.": 'បង្ហាញតែការបញ្ជាទិញនៅថ្ងៃនេះប៉ុណ្ណោះ។',
    'Invoice or customer...': 'វិក្កយបត្រ ឬអតិថិជន...',
    'DATE & TIME': 'កាលបរិច្ឆេទ និងម៉ោង',
    ACTIONS: 'សកម្មភាព',
    ITEMS: 'មុខទំនិញ',
    CHANNEL: 'ប្រភេទការបញ្ជាទិញ',
    PAYMENT: 'ការបង់ប្រាក់',
    Online: 'អនឡាញ',
    Counter: 'នៅហាង',
    Complete: 'រួចរាល់',
    'Mark complete': 'សម្គាល់ថារួចរាល់',
    Receipt: 'បង្កាន់ដៃ',
    Edit: 'កែប្រែ',
    Delete: 'លុប',
    'Edit order': 'កែប្រែការបញ្ជាទិញ',
    'Delete order': 'លុបការបញ្ជាទិញ',
    'Manage profile': 'គ្រប់គ្រងប្រវត្តិរូប',
    'Profile updated.': 'បានកែប្រែប្រវត្តិរូប។',
    'Save profile': 'រក្សាទុកប្រវត្តិរូប',
    'Profile picture': 'រូបភាពប្រវត្តិរូប',
    'Profile picture updated.': 'បានកែប្រែរូបភាពប្រវត្តិរូប។',
    'Profile picture removed.': 'បានលុបរូបភាពប្រវត្តិរូប។',
    'JPG, PNG, or WebP. Maximum size: 2 MB.': 'ប្រភេទ JPG, PNG ឬ WebP។ ទំហំអតិបរមា ២ មេកាបៃ។',
    'Choose photo': 'ជ្រើសរើសរូបភាព',
    'Choose another photo': 'ជ្រើសរើសរូបភាពផ្សេង',
    'Upload photo': 'បង្ហោះរូបភាព',
    'Remove photo': 'លុបរូបភាព',
    'YOUR ACCOUNT': 'គណនីរបស់អ្នក',
    'Current password': 'ពាក្យសម្ងាត់បច្ចុប្បន្ន',
    'New password': 'ពាក្យសម្ងាត់ថ្មី',
    'Confirm new password': 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី',
    'Leave password blank to keep it unchanged.': 'ទុកប្រអប់ពាក្យសម្ងាត់ឱ្យទទេ ប្រសិនបើមិនចង់ប្តូរ។',
    'Print order': 'បោះពុម្ពការបញ្ជាទិញ',
    Print: 'បោះពុម្ព',
    'Print details': 'បោះពុម្ពព័ត៌មានលម្អិត',
    'Print summary': 'បោះពុម្ពសេចក្តីសង្ខេប',
    'Summary for records on this page': 'សេចក្តីសង្ខេបទិន្នន័យក្នុងទំព័រនេះ',
    'Daily sales summary': 'សេចក្តីសង្ខេបការលក់ប្រចាំថ្ងៃ',
    'CASHIER ACCOUNTABILITY': 'គណនេយ្យភាពអ្នកគិតលុយ',
    'Shift history': 'ប្រវត្តិវេន',
    'Shift history.': 'ប្រវត្តិវេន',
    'SHIFT DATE': 'កាលបរិច្ឆេទវេន',
    'Cashier or invoice...': 'ស្វែងរកអ្នកគិតលុយ ឬវិក្កយបត្រ...',
    'Review each opening, closing, cashier, and sale for the day.': 'ពិនិត្យការបើក ការបិទ អ្នកគិតលុយ និងការលក់ប្រចាំថ្ងៃ។',
    'OPENED BY': 'អ្នកបើកវេន',
    'OPEN TIME': 'ម៉ោងបើក',
    'CLOSE TIME': 'ម៉ោងបិទ',
    'ITEMS SOLD': 'ទំនិញបានលក់',
    DETAILS: 'ព័ត៌មានលម្អិត',
    'No shifts found for this date.': 'រកមិនឃើញវេនសម្រាប់កាលបរិច្ឆេទនេះទេ។',
    'Sales in this shift': 'ការលក់ក្នុងវេននេះ',
    'invoices in shift': 'វិក្កយបត្រក្នុងវេន',
    'Shift total': 'សរុបការលក់ក្នុងវេន',
    'Print invoices': 'បោះពុម្ពវិក្កយបត្រ',
    'No sales were recorded in this shift.': 'មិនមានការលក់ត្រូវបានកត់ត្រាក្នុងវេននេះទេ។',
    'Daily sales': 'ការលក់ប្រចាំថ្ងៃ',
    'Print daily invoices': 'បោះពុម្ពវិក្កយបត្រប្រចាំថ្ងៃ',
    'Print product summary': 'បោះពុម្ពសេចក្តីសង្ខេបផលិតផល',
    'DAILY SALES': 'ការលក់ប្រចាំថ្ងៃ',
    'Daily invoices': 'វិក្កយបត្រប្រចាំថ្ងៃ',
    'Daily product sales': 'ការលក់ផលិតផលប្រចាំថ្ងៃ',
    Date: 'កាលបរិច្ឆេទ',
    'invoices for the day': 'វិក្កយបត្រប្រចាំថ្ងៃ',
    'Page total': 'សរុបក្នុងទំព័រ',
    'Print page': 'បោះពុម្ពទំព័រ',
    'Print these invoices': 'បោះពុម្ពវិក្កយបត្រទាំងនេះ',
    'Still open': 'កំពុងបើក',
    Opened: 'បានបើក',
    Closed: 'បានបិទ',
    'Invoice total': 'សរុបវិក្កយបត្រ',
    'No invoices found for this date.': 'រកមិនឃើញវិក្កយបត្រសម្រាប់កាលបរិច្ឆេទនេះទេ។',
    'Product sales total': 'សរុបការលក់ផលិតផល',
    'Total collected including tax': 'សរុបទឹកប្រាក់ទទួលបានរួមទាំងពន្ធ',
    'QUANTITY SOLD': 'ចំនួនលក់',
    'No product sales found for this date.': 'រកមិនឃើញការលក់ផលិតផលសម្រាប់កាលបរិច្ឆេទនេះទេ។',
    Open: 'បើក',
    'Print this page': 'បោះពុម្ពទំព័រនេះ',
    'Export all records': 'នាំចេញទិន្នន័យទាំងអស់',
    'Exporting...': 'កំពុងនាំចេញ...',
    'Page records': 'ទិន្នន័យក្នុងទំព័រ',
    'Records on this page': 'ទិន្នន័យក្នុងទំព័រនេះ',
    records: 'កំណត់ត្រា',
    'Record details': 'ព័ត៌មានលម្អិតកំណត់ត្រា',
    'Availability': 'ស្ថានភាពមានលក់',
    'Discount': 'ការបញ្ចុះតម្លៃ',
    'Status': 'ស្ថានភាព',
    'Date & time': 'កាលបរិច្ឆេទ និងម៉ោង',
    Payment: 'ការទូទាត់',
    Items: 'មុខទំនិញ',
    'Product details': 'ព័ត៌មានលម្អិតផលិតផល',
    'Cashier details': 'ព័ត៌មានលម្អិតអ្នកគិតលុយ',
    'Order details': 'ព័ត៌មានលម្អិតការបញ្ជាទិញ',
    'Record ID': 'លេខសម្គាល់កំណត់ត្រា',
    Name: 'ឈ្មោះ',
    Description: 'ការពិពណ៌នា',
    'Image URL': 'តំណរូបភាព',
    'Created at': 'បង្កើតនៅ',
    'Updated at': 'កែប្រែនៅ',
    Email: 'អ៊ីមែល',
    Role: 'តួនាទី',
    'Customer phone': 'លេខទូរស័ព្ទអតិថិជន',
    'Cashier ID': 'លេខសម្គាល់អ្នកគិតលុយ',
    'Order type': 'ប្រភេទការបញ្ជាទិញ',
    'Shift ID': 'លេខសម្គាល់វេន',
    Item: 'មុខទំនិញ',
    'Item ID': 'លេខសម្គាល់មុខទំនិញ',
    'Product ID': 'លេខសម្គាល់ផលិតផល',
    'Order ID': 'លេខសម្គាល់ការបញ្ជាទិញ',
    'Unit price': 'តម្លៃក្នុងមួយឯកតា',
    'Current product price': 'តម្លៃផលិតផលបច្ចុប្បន្ន',
    'Line total': 'តម្លៃសរុបមុខទំនិញ',
    Close: 'បិទ',
    'This action cannot be undone.': 'សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។',
    'Order items': 'មុខទំនិញក្នុងការបញ្ជាទិញ',
    'Add item': 'បន្ថែមមុខទំនិញ',
    Product: 'ផលិតផល',
    'Select a product': 'ជ្រើសរើសផលិតផល',
    'Currently unavailable': 'មិនមានលក់បច្ចុប្បន្ន',
    'Historical item': 'មុខទំនិញចាស់',
    Quantity: 'បរិមាណ',
    'Remove item': 'លុបមុខទំនិញ',
    'Add at least one product to this order.': 'បន្ថែមផលិតផលយ៉ាងតិចមួយទៅក្នុងការបញ្ជាទិញនេះ។',
    '(prices updated from menu)': '(តម្លៃគណនាឡើងវិញពីម៉ឺនុយ)',
    'Select a product for each new order item.': 'សូមជ្រើសរើសផលិតផលសម្រាប់មុខទំនិញថ្មីនីមួយៗ។',
    'Online orders require a customer name.': 'ការបញ្ជាទិញតាមអនឡាញត្រូវការឈ្មោះអតិថិជន។',
    'Order updated.': 'បានកែប្រែការបញ្ជាទិញ។',
    'Order deleted.': 'បានលុបការបញ្ជាទិញ។',
    'Saving...': 'កំពុងរក្សាទុក...',
    'FROM YOUR CAFE TO THEIR CHAT': 'ពីហាងកាហ្វេទៅកាន់ការជជែករបស់ពួកគេ',
    'Online orders.': 'ការបញ្ជាទិញតាមអនឡាញ។',
    'Share a menu order': 'ចែករំលែកម៉ឺនុយបញ្ជាទិញ',
    'Open customer menu': 'បើកម៉ឺនុយអតិថិជន',
    'Copy customer link': 'ចម្លងតំណអតិថិជន',
    'Build an order': 'រៀបចំការបញ្ជាទិញ',
    'Share current order to Telegram': 'ចែករំលែកការបញ្ជាទិញទៅ Telegram',
    'MANAGER SETUP': 'ការកំណត់អ្នកគ្រប់គ្រង',
    'Your Telegram bot': 'បូត Telegram របស់អ្នក',
    'Bot username': 'ឈ្មោះអ្នកប្រើបូត',
    'Save bot username': 'រក្សាទុកឈ្មោះអ្នកប្រើបូត',
    'YOUR GOOD PEOPLE': 'ក្រុមការងាររបស់អ្នក',
    'Update cashier': 'កែប្រែអ្នកគិតលុយ',
    'Add a cashier': 'បន្ថែមអ្នកគិតលុយ',
    'Full name': 'ឈ្មោះពេញ',
    'Login email': 'អ៊ីមែលចូល',
    'Cancel': 'បោះបង់',
    'Create account': 'បង្កើតគណនី',
    'Edit product': 'កែប្រែផលិតផល',
    'Add to the menu': 'បន្ថែមទៅម៉ឺនុយ',
    'Product name': 'ឈ្មោះផលិតផល',
    'Short description': 'ការពិពណ៌នាខ្លី',
    'Product image URL': 'តំណរូបភាពផលិតផល',
    'Product image': 'រូបភាពផលិតផល',
    'Upload product image': 'ផ្ទុកឡើងរូបភាពផលិតផល',
    'Add a product image URL or upload an image.': 'សូមបញ្ចូលតំណរូបភាពផលិតផល ឬផ្ទុកឡើងរូបភាព។',
    'Available to order': 'អាចបញ្ជាទិញបាន',
    'Save changes': 'រក្សាទុកការផ្លាស់ប្តូរ',
    'A NEW FAVORITE': 'មុខម្ហូបថ្មី',
    'Save cashier': 'រក្សាទុកអ្នកគិតលុយ',
    'Account can sign in': 'អនុញ្ញាតឱ្យគណនីចូល',
    'Leave blank to keep current password': 'ទុកទទេដើម្បីរក្សាពាក្យសម្ងាត់បច្ចុប្បន្ន',
    'At least 6 characters': 'យ៉ាងតិច 6 តួអក្សរ',
    'Your menu is waiting. Add the first product to get started.': 'ម៉ឺនុយរបស់អ្នកកំពុងរង់ចាំ។ បន្ថែមផលិតផលដំបូងដើម្បីចាប់ផ្តើម។',
    'No cashier accounts yet. Add one to let a team member sign in.': 'មិនទាន់មានគណនីអ្នកគិតលុយទេ។ បន្ថែមគណនីដើម្បីឱ្យសមាជិកក្រុមអាចចូលបាន។',
    'cashier accounts': 'គណនីអ្នកគិតលុយ',
    'Share this ordering page with customers. Orders are saved on the cafe server and appear for signed-in staff.': 'ចែករំលែកទំព័របញ្ជាទិញនេះជាមួយអតិថិជន។ ការបញ្ជាទិញត្រូវបានរក្សាទុកនៅលើម៉ាស៊ីនមេហាងកាហ្វេ ហើយបង្ហាញសម្រាប់បុគ្គលិកដែលបានចូលគណនី។',
    'Let customers share an order with your cafe through Telegram.': 'អនុញ្ញាតឱ្យអតិថិជនចែករំលែកការបញ្ជាទិញជាមួយហាងកាហ្វេរបស់អ្នកតាម Telegram។',
    'Or share the current counter order through Telegram.': 'ឬចែករំលែកការបញ្ជាទិញបច្ចុប្បន្នតាម Telegram។',
    'Telegram opens its share screen; a person must select the bot and send the message.': 'Telegram នឹងបើកផ្ទាំងចែករំលែក។ អ្នកត្រូវជ្រើសរើសបូត និងផ្ញើសារដោយខ្លួនឯង។',
    'Our menu is taking a little break': 'ម៉ឺនុយរបស់យើងកំពុងសម្រាកបន្តិច',
    'Please check back soon.': 'សូមត្រឡប់មកពិនិត្យម្តងទៀតឆាប់ៗនេះ។',
    'Customer menu link copied.': 'បានចម្លងតំណម៉ឺនុយអតិថិជន។',
    'Could not copy the link.': 'មិនអាចចម្លងតំណបានទេ។',
    'Completed orders for this day': 'ការបញ្ជាទិញដែលបានបញ្ចប់ក្នុងថ្ងៃនេះ',
    'Walk-in': 'ទិញផ្ទាល់',
    'Started': 'បានចាប់ផ្តើម',
    'admin': 'អ្នកគ្រប់គ្រង',
    'cashier': 'អ្នកគិតលុយ',
    'Pay at cafe': 'បង់ប្រាក់នៅហាង',
    'YOUR ORDER': 'ការបញ្ជាទិញរបស់អ្នក',
    'Remove one': 'ដកចេញមួយ',
    'Add one': 'បន្ថែមមួយ',
    'A LITTLE PERSPECTIVE': 'ទិដ្ឋភាពសង្ខេប',
    'EVERY LITTLE MOMENT': 'រាល់ពេលវេលា',
    'MADE WITH A LITTLE LOVE': 'ធ្វើឡើងដោយក្តីស្រឡាញ់',
    'Walk-in customer': 'អតិថិជនមកទិញផ្ទាល់',
    'A little something?': 'ចង់បានអ្វីមួយទេ?',
    'By units sold this week': 'តាមចំនួនលក់ក្នុងសប្តាហ៍នេះ',
    'Sales by category': 'ការលក់តាមប្រភេទ',
    'All-time revenue and units sold by category': 'ចំណូលសរុប និងចំនួនលក់តាមប្រភេទ',
    'units sold': 'ឯកតាបានលក់',
    'Product sales appear after the first order.': 'ទិន្នន័យលក់ផលិតផលនឹងបង្ហាញបន្ទាប់ពីការបញ្ជាទិញដំបូង។',
    'Enable sound in the sidebar for alerts': 'បើកសំឡេងនៅរបារចំហៀងដើម្បីទទួលការជូនដំណឹង',
    'Online and counter orders': 'ការបញ្ជាទិញអនឡាញ និងនៅហាង',
    'All recorded orders': 'ចំនួនការបញ្ជាទិញទាំងអស់ដែលបានកត់ត្រា',
    'Average across all orders': 'មធ្យមភាគនៃការបញ្ជាទិញទាំងអស់',
    'Average ticket today': 'តម្លៃបញ្ជាទិញជាមធ្យមថ្ងៃនេះ',
    'Preview online menu': 'មើលម៉ឺនុយអនឡាញ',
    'Open point of sale': 'បើកចំណុចលក់',
    'Daily totals including tax': 'ចំនួនសរុបប្រចាំថ្ងៃរួមទាំងពន្ធ',
    'LAST 7 DAYS': '7 ថ្ងៃចុងក្រោយ',
    'By units sold on this day': 'តាមចំនួនលក់ក្នុងថ្ងៃនេះ',
    'Your first order will appear here. A good day starts with one.': 'ការបញ្ជាទិញដំបូងរបស់អ្នកនឹងបង្ហាញនៅទីនេះ។ ថ្ងៃល្អចាប់ផ្តើមពីការបញ្ជាទិញមួយ។',
    'Add a name, category, and price greater than zero.': 'បញ្ចូលឈ្មោះ ប្រភេទ និងតម្លៃធំជាងសូន្យ។',
    'Enter a valid product image URL beginning with http:// or https://.': 'បញ្ចូលតំណរូបភាពត្រឹមត្រូវដែលចាប់ផ្តើមដោយ http:// ឬ https://។',
    'Telegram integration note': 'ចំណាំអំពីការភ្ជាប់ Telegram',
    'Only a manager can access that page.': 'មានតែអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចចូលទៅកាន់ទំព័រនោះបាន។',
    'That email and password do not match an account.': 'អ៊ីមែល និងពាក្យសម្ងាត់នេះមិនត្រូវនឹងគណនីណាមួយទេ។',
    'This account has been disabled. Please contact your cafe manager.': 'គណនីនេះត្រូវបានបិទ។ សូមទាក់ទងអ្នកគ្រប់គ្រងហាងកាហ្វេ។',
    'Your cashier account was disabled or removed. Contact your manager.': 'គណនីអ្នកគិតលុយរបស់អ្នកត្រូវបានបិទ ឬលុបចេញ។ សូមទាក់ទងអ្នកគ្រប់គ្រង។',
    'Shift closed.': 'បានបិទវេន។',
    'Your shift is open. Have a lovely service!': 'វេនរបស់អ្នកបានបើកហើយ។ សូមឱ្យការបម្រើអតិថិជនរលូន!',
    'Open a shift before completing orders.': 'សូមបើកវេនមុនពេលបញ្ចប់ការបញ្ជាទិញ។',
    'Please enter your name so the cafe knows who to prepare the order for.': 'សូមបញ្ចូលឈ្មោះ ដើម្បីឱ្យហាងកាហ្វេដឹងថាត្រូវរៀបចំការបញ្ជាទិញសម្រាប់អ្នកណា។',
    'Product details saved.': 'បានរក្សាទុកព័ត៌មានផលិតផល។',
    'Your new product is on the menu.': 'ផលិតផលថ្មីរបស់អ្នកត្រូវបានបន្ថែមទៅម៉ឺនុយ។',
    'Enter the cashier name and a valid email address.': 'សូមបញ្ចូលឈ្មោះអ្នកគិតលុយ និងអាសយដ្ឋានអ៊ីមែលត្រឹមត្រូវ។',
    'Another account already uses that email address.': 'គណនីមួយទៀតកំពុងប្រើអាសយដ្ឋានអ៊ីមែលនេះរួចហើយ។',
    'Cashier passwords must contain at least 6 characters.': 'ពាក្យសម្ងាត់អ្នកគិតលុយត្រូវមានយ៉ាងតិច 6 តួអក្សរ។',
    'Cashier account updated.': 'បានកែប្រែគណនីអ្នកគិតលុយ។',
    'Cashier account created. They can now sign in.': 'បានបង្កើតគណនីអ្នកគិតលុយ។ ឥឡូវនេះពួកគេអាចចូលប្រើបាន។',
    'Telegram usernames use 5–32 letters, numbers, or underscores.': 'ឈ្មោះអ្នកប្រើ Telegram ត្រូវមានអក្សរ លេខ ឬសញ្ញាគូសក្រោមចំនួន 5–32 តួ។',
    'Telegram bot username saved.': 'បានរក្សាទុកឈ្មោះអ្នកប្រើបូត Telegram។',
    Showing: 'កំពុងបង្ហាញ',
    of: 'ក្នុងចំណោម',
    Previous: 'មុន',
    Next: 'បន្ទាប់',
    Page: 'ទំព័រ',
    Loading: 'កំពុងផ្ទុក...',
    'Open your bot': 'បើកបូតរបស់អ្នក',
    'Online alerts ready': 'ការជូនដំណឹងអនឡាញរួចរាល់',
    'Enable browser sound': 'បើកសំឡេងកម្មវិធីរុករក',
    'New online order': 'មានការបញ្ជាទិញអនឡាញថ្មី',
    'Confirm': 'បញ្ជាក់',
    'Order confirmed.': 'បានបញ្ជាក់ការបញ្ជាទិញ។',
    'Please review and confirm': 'សូមពិនិត្យ និងចុចបញ្ជាក់ដើម្បីបិទសំឡេង',
    'Sound on': 'បើកសំឡេង',
    'Sound off': 'បិទសំឡេង',
    'Sound settings': 'ការកំណត់សំឡេង',
    'Background': 'ផ្ទៃខាងក្រោយ',
    'Background templates': 'គំរូផ្ទៃខាងក្រោយ',
    'Choose a live or image background for your workspace.': 'ជ្រើសរើសផ្ទៃខាងក្រោយមានចលនា ឬរូបភាពសម្រាប់ប្រព័ន្ធរបស់អ្នក។',
    'Template categories': 'ប្រភេទគំរូ',
    'Animated': 'មានចលនា',
    'Heritage': 'វប្បធម៌ខ្មែរ',
    'Cafe': 'ហាងកាហ្វេ',
    'Live': 'ចលនា',
    'Clean Default': 'ផ្ទៃដើមស្អាត',
    'Tech Network': 'បណ្តាញបច្ចេកវិទ្យា',
    'Blue Wave': 'រលកពណ៌ខៀវ',
    'Purple Neon': 'រលកពណ៌ស្វាយ',
    'Aurora Mesh': 'ពន្លឺអូរ៉ូរ៉ា',
    'Cyber Dots': 'ចំណុចរលកសាយប័រ',
    'Coral Glow': 'ពន្លឺផ្កាថ្ម',
    'Angkor Lotus': 'អង្គរ និងផ្កាឈូក',
    'Angkor Sunset': 'ថ្ងៃលិចអង្គរ',
    'Angkor Ivory': 'អង្គរពណ៌សភ្លុក',
    'Khmer Gold': 'ស្លឹកមាសខ្មែរ',
    "Don't Stress Cafe": 'ហាងកាហ្វេស្ងប់ចិត្ត',
    'Sunny Coffee Shop': 'ហាងកាហ្វេពន្លឺថ្ងៃ',
    'Golden Hour Cafe': 'តុកាហ្វេពេលល្ងាច',
    'Overlay dim': 'កម្រិតស្រអាប់',
    'Blur': 'ភាពព្រាល',
    'Card style': 'រចនាប័ទ្មកាត',
    'Glass': 'កញ្ចក់ថ្លា',
    'Solid': 'ពណ៌ពេញ',
    'Reset': 'កំណត់ដើមវិញ',
    'Set as default': 'កំណត់ជាលំនាំដើម',
    'Done': 'រួចរាល់',
    'Background updated.': 'បានផ្លាស់ប្តូរផ្ទៃខាងក្រោយ។',
    'Default background saved for this device.': 'បានរក្សាទុកផ្ទៃខាងក្រោយលំនាំដើមសម្រាប់ឧបករណ៍នេះ។',
    'Background reset to default.': 'បានកំណត់ផ្ទៃខាងក្រោយទៅលំនាំដើមវិញ។',
    'Online order alert': 'ការជូនដំណឹងអនឡាញ',
    'Scan sound': 'សំឡេងស្កេន',
    'Volume': 'កម្រិតសំឡេង',
    'Normal': 'ធម្មតា',
    'Loud': 'ខ្លាំង',
    'Max': 'ខ្លាំងបំផុត',
    'Order barcode scan': 'ស្កេនបាកូដកម្ម៉ង់',
    'Product barcode scan': 'ស្កេនបាកូដផលិតផល',
    'Save points scan': 'ស្កេនសន្សំពិន្ទុ',
    'Test sound': 'សាកល្បងសំឡេង',
    'Test': 'សាកល្បង',
    'View': 'មើល',
    'Ring': 'បន្លឺសំឡេង',
    'Verified': 'បានផ្ទៀងផ្ទាត់',
    'Save points card verified': 'បានផ្ទៀងផ្ទាត់កាតសន្សំពិន្ទុ',
    'Verifying save points card...': 'កំពុងផ្ទៀងផ្ទាត់កាតសន្សំពិន្ទុ...',
    'Digital Menu': 'ម៉ឺនុយឌីជីថល',
    'Digital menu link copied.': 'បានចម្លងតំណម៉ឺនុយឌីជីថល។',
    'Show to cashier to order': 'បង្ហាញទៅអ្នកគិតលុយដើម្បីបញ្ជាទិញ',
    'Sign in required for online menu.': 'ត្រូវចូលគណនីអ្នកគ្រប់គ្រង ឬអ្នកគិតលុយដើម្បីមើលម៉ឺនុយអនឡាញ។',
    'Staff Login Required': 'តម្រូវឱ្យចូលគណនី',
    'Customer View Only': 'សម្រាប់អតិថិជនមើលប៉ុណ្ណោះ',
    'Made with care': 'ធ្វើឡើងដោយយកចិត្តទុកដាក់',
    'Thank you!': 'សូមអរគុណ!',
    'Paid by': 'បង់ដោយ',
    'Have a lovely day. Come back soon!': 'សូមឱ្យមានថ្ងៃដ៏រីករាយ។ សូមអញ្ជើញមកម្តងទៀត!',
    'Enter your password': 'បញ្ចូលពាក្យសម្ងាត់',
    'Print receipt': 'បោះពុម្ពបង្កាន់ដៃ',
    All: 'ទាំងអស់',
    Coffee: 'កាហ្វេ',
    Tea: 'តែ',
    Bakery: 'នំដុត',
    Treats: 'បង្អែម',
    'Cold drinks': 'ភេសជ្ជៈត្រជាក់',
    'Honey oat latte': 'ឡាតេទឹកឃ្មុំ និងទឹកដោះគោអូត',
    'Iced vanilla cloud': 'ភេសជ្ជៈវ៉ានីឡាត្រជាក់',
    'Flat white': 'កាហ្វេហ្វ្លាតវ៉ៃត',
    'Matcha slow-down': 'ម៉ាចាដើម្បីសម្រាក',
    'Peach garden tea': 'តែផ្លែប៉េស',
    'Butter croissant': 'នំក្រូសង់ប៊ឺ',
    'Berry cream toast': 'នំប៉័ងក្រែមបឺរី',
    'Little lemon cake': 'នំក្រូចឆ្មាតូច',
    'Strawberry lemonade': 'ទឹកក្រូចឆ្មាស្ត្របឺរី',
    'Espresso, oat milk & honey': 'អេសប្រេសសូ ទឹកដោះគោអូត និងទឹកឃ្មុំ',
    'Cool, creamy, made with love': 'ត្រជាក់ ឈ្ងុយ និងធ្វើដោយក្តីស្រឡាញ់',
    'A little coffee, a lot of care': 'កាហ្វេបន្តិច ប៉ុន្តែយកចិត្តទុកដាក់ច្រើន',
    'Ceremonial matcha & oat milk': 'ម៉ាចា និងទឹកដោះគោអូត',
    'Black tea with real peach': 'តែខ្មៅជាមួយផ្លែប៉េសស្រស់',
    'Flaky layers, baked this morning': 'ស្រទាប់នំស្រួយ ដុតថ្មីៗព្រឹកនេះ',
    'Sourdough, berries & soft cream': 'នំប៉័ងស៊័រដូ បឺរី និងក្រែមទន់',
    'Bright, soft & just sweet enough': 'ទន់ មានរសជាតិស្រស់ និងផ្អែមល្មម',
    'Fresh strawberries & lemon': 'ស្ត្របឺរីស្រស់ និងក្រូចឆ្មា'
};

Object.assign(km, {
    'ONLINE ORDERING': 'ការបញ្ជាទិញតាមអនឡាញ',
    'Online sales dashboard': 'ផ្ទាំងគ្រប់គ្រងការលក់តាមអនឡាញ',
    'Selected day': 'ថ្ងៃដែលបានជ្រើសរើស',
    'Filter by day': 'ត្រងតាមថ្ងៃ',
    'All time': 'គ្រប់ពេលវេលា',
    'Orders in selected period': 'ការបញ្ជាទិញក្នុងរយៈពេលដែលបានជ្រើសរើស',
    'Products sold': 'ផលិតផលដែលបានលក់',
    'Units in online orders': 'ចំនួនផលិតផលក្នុងការបញ្ជាទិញអនឡាញ',
    'Total sales': 'ការលក់សរុប',
    'Online order totals': 'ទឹកប្រាក់សរុបនៃការបញ្ជាទិញអនឡាញ',
    'Top online products': 'ផលិតផលអនឡាញដែលលក់ដាច់',
    'Quantity and product sales': 'ចំនួន និងការលក់ផលិតផល',
    QUANTITY: 'ចំនួន',
    SALES: 'ការលក់',
    'Online order history': 'ប្រវត្តិការបញ្ជាទិញអនឡាញ',
    'No online product sales for this period.': 'មិនមានការលក់ផលិតផលអនឡាញក្នុងរយៈពេលនេះទេ។',
    'No online orders for this period.': 'មិនមានការបញ្ជាទិញអនឡាញក្នុងរយៈពេលនេះទេ។'
});

Object.assign(km, {
    'System health': 'សុខភាពប្រព័ន្ធ',
    'ADMIN TOOLS': 'ឧបករណ៍គ្រប់គ្រង',
    'Live service status, incident history, and Telegram alerts.': 'ស្ថានភាពសេវាកម្មផ្ទាល់ ប្រវត្តិបញ្ហា និងការជូនដំណឹងតាម Telegram។',
    'Refresh now': 'ធ្វើបច្ចុប្បន្នភាពឥឡូវនេះ',
    'Waiting for monitor': 'កំពុងរង់ចាំកម្មវិធីត្រួតពិនិត្យ',
    'The Node monitor will populate live service status after it sends its first health check.': 'ស្ថានភាពសេវាកម្មនឹងបង្ហាញ បន្ទាប់ពីកម្មវិធី Node ផ្ញើការត្រួតពិនិត្យលើកដំបូង។',
    'Telegram bot': 'Telegram bot',
    'Not configured': 'មិនទាន់កំណត់រចនាសម្ព័ន្ធ',
    Configured: 'បានកំណត់រចនាសម្ព័ន្ធ',
    'Send test message': 'ផ្ញើសារសាកល្បង',
    'Bot token': 'Bot token',
    'Leave blank to keep the saved token': 'ទុកទទេ ដើម្បីរក្សា token ដែលបានរក្សាទុក',
    'Telegram chat ID': 'លេខសម្គាល់ជជែក Telegram',
    'Save bot settings': 'រក្សាទុកការកំណត់ bot',
    'Status check interval (minutes)': 'ចន្លោះពេលពិនិត្យស្ថានភាព (នាទី)',
    'Automatically send a status summary to Telegram at this interval.': 'ផ្ញើសេចក្តីសង្ខេបស្ថានភាពទៅ Telegram ដោយស្វ័យប្រវត្តិតាមចន្លោះពេលនេះ។',
    'Incident report': 'របាយការណ៍បញ្ហា',
    From: 'ចាប់ពី',
    To: 'ដល់',
    'Generate report': 'បង្កើតរបាយការណ៍',
    'recorded changes': 'ការផ្លាស់ប្តូរដែលបានកត់ត្រា',
    'Print report': 'បោះពុម្ពរបាយការណ៍',
    'Recent status changes': 'ការផ្លាស់ប្តូរស្ថានភាពថ្មីៗ',
    Checked: 'បានពិនិត្យ',
    Service: 'សេវាកម្ម',
    Status: 'ស្ថានភាព',
    up: 'ដំណើរការ',
    down: 'ដាច់',
    unknown: 'មិនស្គាល់',
    Details: 'ព័ត៌មានលម្អិត',
    Time: 'ម៉ោង',
    'Test message sent to Telegram.': 'បានផ្ញើសារសាកល្បងទៅ Telegram។',
    'Run simulated alert': 'ដំណើរការការជូនដំណឹងសាកល្បង',
    'Simulated outage and recovery sent to Telegram and added to the report. Real services were not changed.': 'បានផ្ញើការជូនដំណឹងដាច់សេវា និងស្ដារឡើងវិញសាកល្បងទៅ Telegram និងកត់ត្រាក្នុងរបាយការណ៍។ សេវាកម្មពិតមិនត្រូវបានផ្លាស់ប្តូរទេ។',
});

Object.assign(km, {
    'Error Monitor': 'តាមដានកំហុស',
    Backend: 'ផ្នែកម៉ាស៊ីនមេ',
    Frontend: 'ផ្នែកអ្នកប្រើ',
    Count: 'ចំនួន',
    Page: 'ទំព័រ',
    Showing: 'បង្ហាញ',
    of: 'ក្នុងចំណោម',
    Source: 'ប្រភព',
    Type: 'ប្រភេទ',
    Error: 'កំហុស',
    Action: 'សកម្មភាព',
    Search: 'ស្វែងរក',
    Date: 'កាលបរិច្ឆេទ',
    'Grouped application errors, health trends, and operational status.': 'កំហុសកម្មវិធីដែលបានដាក់ជាក្រុម និន្នាការសុខភាព និងស្ថានភាពប្រតិបត្តិការ។',
    'Open errors': 'កំហុសមិនទាន់ដោះស្រាយ',
    'Errors per day': 'កំហុសក្នុងមួយថ្ងៃ',
    'Affected shops': 'ហាងដែលរងផលប៉ះពាល់',
    'Fixed errors': 'កំហុសដែលបានដោះស្រាយ',
    'Backend vs frontend': 'Backend ធៀបនឹង Frontend',
    'API health': 'សុខភាព API',
    'Error groups': 'ក្រុមកំហុស',
    'Test backend error': 'សាកល្បងកំហុស Backend',
    'Test frontend error': 'សាកល្បងកំហុស Frontend',
    'Monitor API returned 404. Deploy its backend routes, run the monitor migration, and set ERROR_MONITOR_ENABLED=true.': 'API តាមដានកំហុសត្រឡប់ 404។ សូមដាក់ពង្រាយ Backend, ដំណើរការ Migration និងកំណត់ ERROR_MONITOR_ENABLED=true។',
    'No data': 'មិនមានទិន្នន័យ',
    'Daily trend': 'និន្នាការប្រចាំថ្ងៃ',
    'All status': 'គ្រប់ស្ថានភាព',
    'All sources': 'គ្រប់ប្រភព',
    'All shops': 'គ្រប់ហាង',
    'Search errors...': 'ស្វែងរកកំហុស...',
    'No errors match these filters.': 'មិនមានកំហុសដែលត្រូវនឹងតម្រងទាំងនេះទេ។',
    'Newest activity first. Refresh keeps the selected filters and open details.': 'សកម្មភាពថ្មីបំផុតមុនគេ។ ការធ្វើបច្ចុប្បន្នភាពរក្សាតម្រង និងព័ត៌មានលម្អិតដែលកំពុងបើក។',
    'Unable to load error monitor.': 'មិនអាចផ្ទុកការតាមដានកំហុសបានទេ។',
    'Unable to update error status.': 'មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពកំហុសបានទេ។',
    'Unknown location': 'មិនស្គាល់ទីតាំង',
    'No stack trace available.': 'មិនមានព័ត៌មាន stack trace ទេ។',
    'Mark fixed': 'សម្គាល់ថាបានដោះស្រាយ',
    'First seen': 'បានឃើញដំបូង',
    'Last seen': 'បានឃើញចុងក្រោយ',
    'Shop ID': 'លេខសម្គាល់ហាង',
    'User ID': 'លេខសម្គាល់អ្នកប្រើ',
    '7 days': '៧ ថ្ងៃ',
    '30 days': '៣០ ថ្ងៃ'
});

Object.assign(km, {
    'Save points': 'សន្សំពិន្ទុ',
    'Save points.': 'សន្សំពិន្ទុ។',
    'SAVE POINTS': 'សន្សំពិន្ទុ',
    'SAVE POINTS CARD': 'កាតសន្សំពិន្ទុ',
    'SAVE POINTS RULE': 'លក្ខខណ្ឌសន្សំពិន្ទុ',
    'CUSTOMER LOYALTY': 'ភក្ដីភាពអតិថិជន',
    'Save points card': 'កាតសន្សំពិន្ទុ',
    'New save points card': 'បង្កើតកាតសន្សំពិន្ទុថ្មី',
    'Edit save points card': 'កែប្រែកាតសន្សំពិន្ទុ',
    'Save card': 'រក្សាទុកកាត',
    'New card': 'កាតថ្មី',
    'Find': 'ស្វែងរក',
    'Find card': 'ស្វែងរកកាត',
    'Looking...': 'កំពុងស្វែងរក...',
    'Scan QR': 'ស្កេន QR',
    'Scan save points QR': 'ស្កេន QR កាតសន្សំពិន្ទុ',
    'Scan save points card QR': 'ស្កេន QR កាតសន្សំពិន្ទុ',
    'Save points card scanned.': 'បានស្កេនកាតសន្សំពិន្ទុរួចរាល់។',
    'Save points card attached': 'បានភ្ជាប់កាតសន្សំពិន្ទុ',
    'Save points card created.': 'បានបង្កើតកាតសន្សំពិន្ទុ។',
    'Save points card updated.': 'បានកែប្រែកាតសន្សំពិន្ទុ។',
    'Save points card removed.': 'បានលុបកាតសន្សំពិន្ទុ។',
    'Telegram phone number': 'លេខទូរស័ព្ទ Telegram',
    'Phone or Telegram number': 'លេខទូរស័ព្ទ ឬ Telegram',
    'Telegram chat ID or @username': 'លេខសម្គាល់ Telegram ឬ @username',
    'Code, phone or QR': 'កូដ លេខទូរស័ព្ទ ឬ QR',
    'Card code, phone or QR': 'កូដកាត លេខទូរស័ព្ទ ឬ QR',
    'Card code': 'កូដកាត',
    'Use available reward': 'ប្រើរង្វាន់ដែលមាន',
    'Collect points only (no reward)': 'សន្សំពិន្ទុតែប៉ុណ្ណោះ (មិនប្រើរង្វាន់)',
    'Save points discount': 'បញ្ចុះតម្លៃសន្សំពិន្ទុ',
    'Save points reward': 'រង្វាន់សន្សំពិន្ទុ',
    'Free item included': 'រួមបញ្ចូលមុខទំនិញឥតគិតថ្លៃ',
    'Cycle': 'ជុំបច្ចុប្បន្ន',
    'This cycle': 'ជុំនេះ',
    'visits': 'ដង',
    'Total visits': 'ចំនួនដងមកសរុប',
    'Total spending': 'ការចំណាយសរុប',
    'total spending': 'ការចំណាយសរុប',
    'Last visit': 'មកចុងក្រោយ',
    'LAST VISIT': 'មកចុងក្រោយ',
    'VISITS': 'ចំនួនដង',
    'SPENDING': 'ការចំណាយ',
    'REWARDS': 'រង្វាន់',
    'TELEGRAM PHONE': 'លេខ Telegram',
    'Next reward': 'រង្វាន់បន្ទាប់',
    'after': 'បន្ទាប់ពី',
    'Rewards': 'រង្វាន់',
    'Rewards ready': 'រង្វាន់រួចរាល់',
    'ready': 'រួចរាល់',
    'Expired': 'ផុតកំណត់',
    'Expired promotion': 'ប្រូម៉ូសិនផុតកំណត់',
    'This promotion is expired.': 'ប្រូម៉ូសិននេះបានផុតកំណត់ហើយ។',
    'This save points card is expired.': 'កាតសន្សំពិន្ទុនេះបានផុតកំណត់ហើយ។',
    'Save points condition is not complete yet.': 'លក្ខខណ្ឌសន្សំពិន្ទុមិនទាន់គ្រប់គ្រាន់នៅឡើយទេ។',
    'Pay': 'ទូទាត់',
    'Processing...': 'កំពុងដំណើរការ...',
    'Print': 'បោះពុម្ព',
    'Summary': 'សង្ខេប',
    'Export': 'នាំចេញ',
    'Scan': 'ស្កេន',
    'Search...': 'ស្វែងរក...',
    'Add': 'បន្ថែម',
    'Save': 'រក្សាទុក',
    'Clear': 'សម្អាត',
    'Cart': 'កន្ត្រក',
    'Empty cart': 'កន្ត្រកទទេ',
    'Code / phone': 'កូដ / លេខទូរស័ព្ទ',
    'Invoice': 'វិក្កយបត្រ',
    'Done': 'រួចរាល់',
    'New Order': 'បញ្ជាទិញថ្មី',
    'Open Menu': 'បើកម៉ឺនុយ',
    'Copy Link': 'ចម្លងតំណ',
    'Telegram Bot': 'Telegram Bot',
    'Send Offer': 'ផ្ញើប្រូម៉ូសិន',
    'New Card': 'កាតថ្មី',
    'New Rule': 'លក្ខខណ្ឌថ្មី',
    'New Promo': 'ប្រូម៉ូសិនថ្មី',
    'New Cashier': 'អ្នកគិតលុយថ្មី',
    'New Category': 'ប្រភេទថ្មី',
    'Download': 'ទាញយក',
    'Sync': 'ធ្វើសមកាលកម្ម',
    'Check': 'ពិនិត្យ',
    'POS': 'ចំណុចលក់',
    'Show QR code': 'បង្ហាញ QR កូដ',
    'Print card': 'បោះពុម្ពកាត',
    'Record a visit': 'កត់ត្រាការមកទិញ',
    'Record visit': 'កត់ត្រាការមក',
    'Spending amount': 'ទឹកប្រាក់ចំណាយ',
    'Visit history': 'ប្រវត្តិការមកទិញ',
    'Recorded by': 'កត់ត្រាដោយ',
    'Visit recorded.': 'បានកត់ត្រាការមកទិញ។',
    'Visit recorded. New reward': 'បានកត់ត្រាការមកទិញ។ រង្វាន់ថ្មី',
    'Order completed. Customer earned reward': 'ការបញ្ជាទិញរួចរាល់។ អតិថិជនទទួលបានរង្វាន់',
    'Send special offer': 'ផ្ញើការផ្តល់ជូនពិសេស',
    'Send a special offer': 'ផ្ញើការផ្តល់ជូនពិសេស',
    'SPECIAL OFFER': 'ការផ្តល់ជូនពិសេស',
    'Send to every customer who has save points': 'ផ្ញើទៅអតិថិជនទាំងអស់ដែលមានពិន្ទុសន្សំ',
    'Selected customers': 'អតិថិជនដែលបានជ្រើសរើស',
    'Reward for this offer': 'រង្វាន់សម្រាប់ការផ្តល់ជូននេះ',
    'Message only (no reward)': 'ផ្ញើតែសារ (គ្មានរង្វាន់)',
    'Percent discount': 'បញ្ចុះតម្លៃជាភាគរយ',
    'Free product': 'ផលិតផលឥតគិតថ្លៃ',
    'Send to Telegram': 'ផ្ញើទៅ Telegram',
    'Save points reward rules': 'លក្ខខណ្ឌរង្វាន់សន្សំពិន្ទុ',
    'Add rule': 'បន្ថែមលក្ខខណ្ឌ',
    'New save points rule': 'បង្កើតលក្ខខណ្ឌសន្សំពិន្ទុថ្មី',
    'Edit save points rule': 'កែប្រែលក្ខខណ្ឌសន្សំពិន្ទុ',
    'Rule name': 'ឈ្មោះលក្ខខណ្ឌ',
    'Required visits (times)': 'ចំនួនដងមកតម្រូវ',
    'Required spending (USD)': 'ការចំណាយតម្រូវ (USD)',
    'Reward type': 'ប្រភេទរង្វាន់',
    'Rule is active': 'លក្ខខណ្ឌកំពុងដំណើរការ',
    'Save rule': 'រក្សាទុកលក្ខខណ្ឌ',
    'Loyalty Telegram bot': 'បូត Telegram សន្សំពិន្ទុ',
    'Loyalty bot token': 'Token បូតសន្សំពិន្ទុ',
    'Save bot token': 'រក្សាទុក Token បូត',
    'Sync Telegram chats': 'ធ្វើសមកាលកម្ម Telegram',
    'SAVE POINTS CUSTOMERS': 'អតិថិជនសន្សំពិន្ទុ',
    'TOTAL VISITS': 'ចំនួនដងមកសរុប',
    'CUSTOMER SPENDING': 'ការចំណាយរបស់អតិថិជន',
    'REWARDS & DISCOUNTS': 'រង្វាន់ និងការបញ្ចុះតម្លៃ',
    'Top save points customers': 'អតិថិជនសន្សំពិន្ទុច្រើនជាងគេ',
    'Recent visits': 'ការមកទិញថ្មីៗ',
    'Recent rewards': 'រង្វាន់ថ្មីៗ',
    'All customers': 'អតិថិជនទាំងអស់',
    'Customers with save points': 'អតិថិជនមានពិន្ទុសន្សំ',
    'Has available reward': 'មានរង្វាន់អាចប្រើបាន',
    'Telegram connected': 'បានភ្ជាប់ Telegram',
    'Most recent': 'ថ្មីៗបំផុត',
    'Highest spending': 'ចំណាយច្រើនបំផុត',
    'Most visits': 'មកញឹកញាប់បំផុត',
    'customers selected': 'អតិថិជនបានជ្រើស',
    'Send offer to selected': 'ផ្ញើការផ្តល់ជូនទៅអ្នកដែលបានជ្រើស',
    'Clear selection': 'សម្អាតការជ្រើស',
    'customers': 'អតិថិជន',
    'Telegram chat ID (numeric)': 'លេខសម្គាល់ Telegram (លេខ)',
    'Check bot': 'ពិនិត្យបូត',
    'Checking...': 'កំពុងពិនិត្យ...',
    'with visits': 'នាក់មានប្រវត្តិមកទិញ',
    'visits today': 'ដងថ្ងៃនេះ',
    'today': 'ថ្ងៃនេះ',
    'used': 'បានប្រើ',
    'saved': 'បានសន្សំ',
    'By total spending and visits': 'តាមការចំណាយសរុប និងចំនួនដងមកទិញ',
    'Customer spending analytics appear after the first visit.': 'ការវិភាគការចំណាយរបស់អតិថិជននឹងបង្ហាញបន្ទាប់ពីការមកទិញលើកដំបូង។',
    'Latest QR scans and check-ins': 'ការស្កេន QR និងការកត់ត្រាថ្មីៗ',
    'No visits recorded yet.': 'មិនទាន់មានការកត់ត្រាការមកទិញនៅឡើយទេ។',
    'Earned discounts and special offers': 'ការបញ្ចុះតម្លៃដែលទទួលបាន និងការផ្តល់ជូនពិសេស',
    'Special offer': 'ការផ្តល់ជូនពិសេស',
    'Save points rule': 'លក្ខខណ្ឌសន្សំពិន្ទុ',
    'No rewards earned yet.': 'មិនទាន់មានរង្វាន់ដែលទទួលបាននៅឡើយទេ។',
    'Configure visits and spending needed for a discount or free product.': 'កំណត់ចំនួនដងមក និងការចំណាយដែលត្រូវការដើម្បីទទួលបានការបញ្ចុះតម្លៃ ឬផលិតផលឥតគិតថ្លៃ។',
    'RULE': 'លក្ខខណ្ឌ',
    'REQUIREMENT': 'តម្រូវការ',
    'REWARD': 'រង្វាន់',
    'Edit rule': 'កែប្រែលក្ខខណ្ឌ',
    'Delete rule': 'លុបលក្ខខណ្ឌ',
    'No save points rules yet. Add a rule like 10 visits & $20 spend for 10% discount or free coffee.': 'មិនទាន់មានលក្ខខណ្ឌសន្សំពិន្ទុទេ។ បន្ថែមលក្ខខណ្ឌដូចជា មក 10 ដង និងចំណាយ $20 ដើម្បីទទួលបានបញ្ចុះតម្លៃ 10% ឬកាហ្វេឥតគិតថ្លៃ។',
    'TELEGRAM AUTO-SEND': 'ផ្ញើ Telegram ស្វ័យប្រវត្តិ',
    'Customers receive automatic Telegram messages when they earn a reward or when you send a special offer.': 'អតិថិជននឹងទទួលបានសារ Telegram ដោយស្វ័យប្រវត្តិ ពេលពួកគេទទួលបានរង្វាន់ ឬពេលអ្នកផ្ញើការផ្តល់ជូនពិសេស។',
    'Currently using the System Health monitor bot. Paste a dedicated Save Points bot token from @BotFather if you want a separate bot.': 'បច្ចុប្បន្នកំពុងប្រើបូតត្រួតពិនិត្យសុខភាពប្រព័ន្ធ។ សូមបញ្ចូល Token បូតសន្សំពិន្ទុដោយឡែកពី @BotFather ប្រសិនបើអ្នកចង់ប្រើបូតផ្សេង។',
    'Webhook active on another service — sync is disabled until you use a bot without a webhook.': 'មាន Webhook កំពុងដំណើរការនៅសេវាកម្មផ្សេង — ការធ្វើសមកាលកម្មត្រូវបានបិទ រហូតដល់អ្នកប្រើបូតដែលគ្មាន Webhook។',
    'Ready for auto-messaging and chat sync.': 'រួចរាល់សម្រាប់ការផ្ញើសារស្វ័យប្រវត្តិ និងធ្វើសមកាលកម្មជជែក។',
    'Leave blank to keep saved token': 'ទុកទទេដើម្បីរក្សា Token ដែលបានរក្សាទុក',
    'Paste Telegram bot token': 'បញ្ចូល Token បូត Telegram',
    'Syncing...': 'កំពុងធ្វើសមកាលកម្ម...',
    'Delete save points card for': 'លុបកាតសន្សំពិន្ទុសម្រាប់',
    'Rule disabled.': 'បានបិទលក្ខខណ្ឌ។',
    'Rule activated.': 'បានបើកលក្ខខណ្ឌ។',
    'Delete this rule?': 'តើអ្នកចង់លុបលក្ខខណ្ឌនេះមែនទេ?',
    'Save points rule removed.': 'បានលុបលក្ខខណ្ឌសន្សំពិន្ទុ។',
    'Loyalty Telegram bot token saved.': 'បានរក្សាទុក Token បូត Telegram សន្សំពិន្ទុ។',
    'is connected and ready.': 'ត្រូវបានភ្ជាប់ និងរួចរាល់។',
    'Telegram linked for customers': 'បានភ្ជាប់ Telegram សម្រាប់អតិថិជន',
    'No new Telegram chats matched yet.': 'មិនទាន់មានការជជែក Telegram ថ្មីត្រូវគ្នាទេ។',
    'Create customer QR cards, scan visits and spending, manage discount rules, and send special offers on Telegram.': 'បង្កើតកាត QR អតិថិជន ស្កេនការមកទិញ និងការចំណាយ គ្រប់គ្រងលក្ខខណ្ឌបញ្ចុះតម្លៃ និងផ្ញើការផ្តល់ជូនពិសេសតាម Telegram។',
    'Search customer name, phone or card code...': 'ស្វែងរកឈ្មោះអតិថិជន លេខទូរស័ព្ទ ឬកូដកាត...',
    'Filter customers': 'ត្រងអតិថិជន',
    'Sort customers': 'តម្រៀបអតិថិជន',
    'Select all customers on this page': 'ជ្រើសរើសអតិថិជនទាំងអស់ក្នុងទំព័រនេះ',
    'Select': 'ជ្រើសរើស',
    'QR': 'QR',
    'Edit card': 'កែប្រែកាត',
    'Delete card': 'លុបកាត',
    'No save points cards match this search.': 'មិនមានកាតសន្សំពិន្ទុត្រូវនឹងការស្វែងរកនេះទេ។',
    'No save points cards yet. Create one for a customer to start collecting visits.': 'មិនទាន់មានកាតសន្សំពិន្ទុទេ។ សូមបង្កើតកាតមួយសម្រាប់អតិថិជនដើម្បីចាប់ផ្តើមសន្សំ។',
    'Enter a name for this save points rule.': 'សូមបញ្ចូលឈ្មោះសម្រាប់លក្ខខណ្ឌសន្សំពិន្ទុនេះ។',
    'Set how many visits or how much spending is needed to earn this reward.': 'កំណត់ចំនួនដងមកទិញ ឬទឹកប្រាក់ចំណាយដែលត្រូវការដើម្បីទទួលបានរង្វាន់នេះ។',
    'Enter a discount percentage between 1 and 100.': 'សូមបញ្ចូលភាគរយបញ្ចុះតម្លៃចន្លោះពី 1 ដល់ 100។',
    'Select the free coffee or product for this reward.': 'សូមជ្រើសរើសកាហ្វេ ឬផលិតផលឥតគិតថ្លៃសម្រាប់រង្វាន់នេះ។',
    'Save points rule updated.': 'បានកែប្រែលក្ខខណ្ឌសន្សំពិន្ទុ។',
    'Save points rule created.': 'បានបង្កើតលក្ខខណ្ឌសន្សំពិន្ទុ។',
    'For example: Loyal cafe guest': 'ឧទាហរណ៍៖ អតិថិជនប្រចាំហាង',
    'When a customer reaches both the required visits and spending in their current cycle, this reward is issued automatically and sent via Telegram.': 'ពេលអតិថិជនឈានដល់ចំនួនដងមកទិញ និងការចំណាយតាមតម្រូវការក្នុងជុំបច្ចុប្បន្ន រង្វាន់នេះនឹងត្រូវចេញ និងផ្ញើតាម Telegram ដោយស្វ័យប្រវត្តិ។',
    'Enter the customer name and their phone or Telegram number.': 'សូមបញ្ចូលឈ្មោះអតិថិជន និងលេខទូរស័ព្ទ Telegram របស់ពួកគេ។',
    'Note': 'ចំណាំ',
    'Favorite drink, allergies, preferences...': 'ភេសជ្ជៈដែលចូលចិត្ត ការតមអាហារ ឬចំណូលចិត្ត...',
    'Telegram bots cannot send messages to personal @usernames. Enter a numeric chat ID (e.g. 5551234), or leave blank and ask the customer to tap Start on your bot.': 'បូត Telegram មិនអាចផ្ញើសារទៅ @username ផ្ទាល់ខ្លួនបានទេ។ សូមបញ្ចូលលេខសម្គាល់ chat ID ជាលេខ (ឧ. 5551234) ឬទុកទទេ ហើយឱ្យអតិថិជនចុច Start លើបូតរបស់អ្នក។',
    'Every card gets a unique QR code. A Telegram phone number is required. Bots can only message a numeric Telegram chat ID after the customer presses Start on your bot.': 'កាតនីមួយៗទទួលបាន QR កូដតែមួយគត់។ តម្រូវឱ្យមានលេខទូរស័ព្ទ Telegram។ បូតអាចផ្ញើសារទៅកាន់ chat ID ជាលេខបានតែបន្ទាប់ពីអតិថិជនចុច Start លើបូតរបស់អ្នកប៉ុណ្ណោះ។',
    'No new Telegram messages matched yet. Ask the customer to tap Start in the bot.': 'មិនទាន់មានសារ Telegram ថ្មីត្រូវគ្នាទេ។ សូមឱ្យអតិថិជនចុច Start ក្នុងបូត។',
    'Goodday Cafe save points': 'កាតសន្សំពិន្ទុ Goodday Cafe',
    'Show this QR or code at the counter to add visits, spending points and rewards.': 'បង្ហាញ QR ឬកូដនេះនៅបញ្ជរ ដើម្បីបន្ថែមចំនួនដងមកទិញ ពិន្ទុចំណាយ និងរង្វាន់។',
    'Open Telegram auto-reward link': 'បើកតំណភ្ជាប់ Telegram ទទួលរង្វាន់ស្វ័យប្រវត្តិ',
    'Check Telegram connection': 'ពិនិត្យការភ្ជាប់ Telegram',
    'Reward message sent to the customer.': 'បានផ្ញើសាររង្វាន់ទៅអតិថិជន។',
    'The message could not be sent.': 'មិនអាចផ្ញើសារបានទេ។',
    'Cancel this reward?': 'តើអ្នកចង់បោះបង់រង្វាន់នេះមែនទេ?',
    'Reward cancelled.': 'បានបោះបង់រង្វាន់។',
    'Phone': 'ទូរស័ព្ទ',
    'Telegram': 'Telegram',
    'Sent': 'បានផ្ញើ',
    'Order': 'ការបញ្ជាទិញ',
    'Write the special offer message for your customers.': 'សរសេរសារផ្តល់ជូនពិសេសសម្រាប់អតិថិជនរបស់អ្នក។',
    'Choose the free product for this offer.': 'ជ្រើសរើសផលិតផលឥតគិតថ្លៃសម្រាប់ការផ្តល់ជូននេះ។',
    'Special offer sent.': 'បានផ្ញើការផ្តល់ជូនពិសេស។',
    'Special offer results': 'លទ្ធផលនៃការផ្តល់ជូនពិសេស',
    'Failed': 'បរាជ័យ',
    'Rewards issued': 'រង្វាន់បានចេញ',
    'Only the first 200 customers were processed. Send again for the rest.': 'បានដំណើរការតែអតិថិជន 200 នាក់ដំបូងប៉ុណ្ណោះ។ សូមផ្ញើម្តងទៀតសម្រាប់អ្នកនៅសល់។',
    'First problem': 'បញ្ហាដំបូង',
    'Select customers from the table first.': 'សូមជ្រើសរើសអតិថិជនពីតារាងជាមុនសិន។',
    'Message': 'សារ',
    'Customers receive the message on Telegram. Add a reward to make the offer stronger.': 'អតិថិជននឹងទទួលបានសារតាម Telegram។ បន្ថែមរង្វាន់ដើម្បីទាក់ទាញអតិថិជនកាន់តែច្រើន។',
    'Sending...': 'កំពុងផ្ញើ...',
    'Scan a save points QR code or enter the card code / phone number.': 'ស្កេន QR កាតសន្សំពិន្ទុ ឬបញ្ចូលកូដកាត / លេខទូរស័ព្ទ។',
    'Find the customer save points card first.': 'សូមស្វែងរកកាតសន្សំពិន្ទុរបស់អតិថិជនជាមុនសិន។',
    'Enter how much the customer spent.': 'សូមបញ្ចូលទឹកប្រាក់ដែលអតិថិជនបានចំណាយ។',
    'Scan the customer QR card or type the card code / phone number, then enter what they spent.': 'ស្កេនកាត QR អតិថិជន ឬវាយកូដកាត / លេខទូរស័ព្ទ រួចបញ្ចូលទឹកប្រាក់ដែលពួកគេបានចំណាយ។',
    'Optional note': 'ចំណាំបន្ថែម (មិនបាច់ក៏បាន)',
    'This is not a save points QR code.': 'នេះមិនមែនជា QR កូដកាតសន្សំពិន្ទុទេ។',
    'Remove save points card': 'ដកកាតសន្សំពិន្ទុចេញ',
    'Save points card code or phone': 'កូដកាតសន្សំពិន្ទុ ឬលេខទូរស័ព្ទ',
    '...': '...',
    'Scan product QR or barcode': 'ស្កេន QR ឬបាកូដផលិតផល',
    'Barcode': 'បាកូដ',
    'Generated automatically if left blank': 'បង្កើតដោយស្វ័យប្រវត្តិប្រសិនបើទុកទទេ',
    'available': 'អាចប្រើបាន',
    'Used': 'បានប្រើ',
    'Cancelled': 'បានបោះបង់',
    'void': 'បានបោះបង់',
    'Place the customer save points QR card in the camera view. It will fill the card code automatically.': 'ដាក់កាត QR សន្សំពិន្ទុរបស់អតិថិជននៅមុខកាមេរ៉ា។ វានឹងបំពេញកូដកាតដោយស្វ័យប្រវត្តិ។',
    'Place the customer save points QR card in the camera view to attach it to this order.': 'ដាក់កាត QR សន្សំពិន្ទុរបស់អតិថិជននៅមុខកាមេរ៉ា ដើម្បីភ្ជាប់ទៅការបញ្ជាទិញនេះ។',
    'Place a product QR code or barcode in the camera view. The scanner stays open for the next scan.': 'ដាក់ QR កូដ ឬបាកូដផលិតផលនៅមុខកាមេរ៉ា។ ម៉ាស៊ីនស្កេននឹងបើកសម្រាប់ការស្កេនបន្ទាប់។',
    'POINT OF SALE': 'ចំណុចលក់',
});

Object.assign(km, {
    // Navigation, roles & support mode
    'PLATFORM': 'វេទិកា',
    'Platform Console': 'ផ្ទាំងគ្រប់គ្រងវេទិកា',
    'Owner Profile': 'គណនីម្ចាស់វេទិកា',
    'Super Admin Console': 'ផ្ទាំងគ្រប់គ្រងអ្នកគ្រប់គ្រងកំពូល',
    'Super Admin Profile': 'គណនីអ្នកគ្រប់គ្រងកំពូល',
    'Shop & Profile': 'ហាង និងគណនី',
    'Profile & Shop Settings': 'គណនី និងការកំណត់ហាង',
    'My Profile': 'គណនីរបស់ខ្ញុំ',
    'Promo Slides': 'ស្លាយប្រូម៉ូសិន',
    'Stock Alerts': 'ការជូនដំណឹងស្តុក',
    'super_admin': 'អ្នកគ្រប់គ្រងកំពូល',
    'Support mode': 'របៀបជំនួយ',
    'Exit shop view': 'ចាកចេញពីទិដ្ឋភាពហាង',
    'Subscription Expired': 'ការជាវបានផុតកំណត់',
    'Shop Suspended': 'ហាងត្រូវបានផ្អាក',
    'Sign out': 'ចាកចេញ',
    'items': 'មុខ',

    // Promo Slides
    'PUBLIC MENU BANNERS': 'បដាម៉ឺនុយសាធារណៈ',
    'Featured promotional banners shown on your public QR menu.': 'បដាផ្សព្វផ្សាយពិសេសដែលបង្ហាញនៅលើម៉ឺនុយ QR សាធារណៈរបស់អ្នក។',
    'Add Slide': 'បន្ថែមស្លាយ',
    'Edit Slide': 'កែសម្រួលស្លាយ',
    'BANNER': 'បដា',
    'ORDER': 'លំដាប់',
    'No link': 'គ្មានតំណភ្ជាប់',
    'Hidden': 'បានលាក់',
    'No promotional slides yet. Add your first banner.': 'មិនទាន់មានស្លាយប្រូម៉ូសិនទេ។ បន្ថែមបដាដំបូងរបស់អ្នក។',
    'Title': 'ចំណងជើង',
    'Optional Link URL': 'តំណភ្ជាប់ URL (មិនបាច់ក៏បាន)',
    'Display Order': 'លំដាប់បង្ហាញ',
    'Show on public QR menu': 'បង្ហាញនៅលើម៉ឺនុយ QR សាធារណៈ',
    'Slide updated.': 'បានធ្វើបច្ចុប្បន្នភាពស្លាយ។',
    'Slide created.': 'បានបង្កើតស្លាយ។',
    'Slide removed.': 'បានលុបស្លាយ។',

    // Stock Alerts (Pro)
    'PRO INVENTORY': 'ស្តុកទំនិញ Pro',
    'Stock Alerts (Pro Plan)': 'ការជូនដំណឹងស្តុក (គម្រោង Pro)',
    'Track ingredient quantities and get instant low-stock warnings before running out during rush hours.': 'តាមដានបរិមាណវត្ថុធាតុដើម និងទទួលការព្រមានពេលស្តុកជិតអស់។',
    'Upgrade to Pro': 'ដំឡើងទៅគម្រោង Pro',
    'Monitor ingredient stock levels and highlight items at or below reorder threshold.': 'តាមដានកម្រិតស្តុកវត្ថុធាតុដើម និងបង្ហាញមុខទំនិញដែលដល់កម្រិតត្រូវបញ្ជាទិញបន្ថែម។',
    'Add Stock Item': 'បន្ថែមមុខស្តុក',
    'Edit Stock Item': 'កែសម្រួលមុខស្តុក',
    'TRACKED ITEMS': 'មុខទំនិញដែលបានតាមដាន',
    'LOW STOCK ALERTS': 'ការជូនដំណឹងស្តុកទាប',
    'Reorder needed soon': 'ត្រូវបញ្ជាទិញបន្ថែមឆាប់ៗ',
    'All stock healthy': 'ស្តុកទាំងអស់គ្រប់គ្រាន់',
    'ITEM': 'មុខទំនិញ',
    'SKU': 'កូដ SKU',
    'QUANTITY': 'បរិមាណ',
    'REORDER AT': 'កម្រិតជូនដំណឹង',
    'Low Stock': 'ស្តុកទាប',
    'Healthy': 'គ្រប់គ្រាន់',
    'No stock items tracked yet.': 'មិនទាន់មានមុខទំនិញស្តុកទេ។',
    'Item Name': 'ឈ្មោះមុខទំនិញ',
    'SKU (optional)': 'កូដ SKU (មិនបាច់ក៏បាន)',
    'Unit': 'ឯកតា',
    'Current Quantity': 'បរិមាណបច្ចុប្បន្ន',
    'Reorder Alert Level': 'កម្រិតជូនដំណឹងពេលស្តុកទាប',
    'Stock item updated.': 'បានធ្វើបច្ចុប្បន្នភាពស្តុក។',
    'Stock item added.': 'បានបន្ថែមមុខស្តុក។',
    'Stock Management & Low Stock Alerts (Pro Plan)': 'ការគ្រប់គ្រងស្តុក និងជូនដំណឹងស្តុកទាប (គម្រោង Pro)',
    'Filter any product to track quantity, get automatic low-stock alerts when orders deduct stock, restock to auto-reset alerts, and review full stock history.': 'ជ្រើសរើសទំនិញណាមួយដើម្បីតាមដានចំនួនស្តុក ទទួលការជូនដំណឹងពេលស្តុកទាប បន្ថែមស្តុកដើម្បីបិទការជូនដំណឹងដោយស្វ័យប្រវត្តិ និងមើលប្រវត្តិស្តុក។',
    'Track selected products, receive automatic low-stock alerts on sales, restock to auto-clear alerts, and audit every update.': 'តាមដានទំនិញដែលបានជ្រើស ទទួលការជូនដំណឹងស្តុកទាបដោយស្វ័យប្រវត្តិពេលលក់ បន្ថែមស្តុកដើម្បីបិទការជូនដំណឹង និងពិនិត្យប្រវត្តិ។',
    'Track Product': 'តាមដានទំនិញ',
    'TRACKED PRODUCTS': 'ទំនិញដែលបានតាមដាន',
    'No stock required when adding products': 'មិនចាំបាច់បញ្ចូលស្តុកពេលបង្កើតទំនិញ',
    'HEALTHY STOCK': 'ស្តុកគ្រប់គ្រាន់',
    'Above alert threshold': 'លើសពីកម្រិតជូនដំណឹង',
    'HISTORY LOGS': 'កំណត់ត្រាប្រវត្តិ',
    'Recent stock changes': 'ការផ្លាស់ប្តូរស្តុកថ្មីៗ',
    'Low Stock Alert': 'ការជូនដំណឹងស្តុកទាប',
    'Restock above the alert threshold to automatically clear the alert.': 'បន្ថែមស្តុកឱ្យលើសកម្រិតជូនដំណឹង ដើម្បីបិទការជូនដំណឹងដោយស្វ័យប្រវត្តិ។',
    'Restock': 'បន្ថែមស្តុក',
    'Tracked Stock': 'ស្តុកដែលបានតាមដាន',
    'Stock History': 'ប្រវត្តិស្តុក',
    'Filter tracked product name, category, or SKU...': 'ស្វែងរកឈ្មោះទំនិញ ប្រភេទ ឬ SKU...',
    'PRODUCT / ITEM': 'ទំនិញ / មុខទំនិញ',
    'CURRENT STOCK': 'ស្តុកបច្ចុប្បន្ន',
    'ALERT AT (<=)': 'ជូនដំណឹងពេល (<=)',
    'LAST UPDATED': 'កែប្រែចុងក្រោយ',
    'Linked product': 'ភ្ជាប់ជាមួយទំនិញ',
    'Custom item': 'មុខទំនិញផ្ទាល់ខ្លួន',
    'Edit Threshold': 'កែកម្រិតជូនដំណឹង',
    'Stop tracking': 'ឈប់តាមដាន',
    'Stock tracking removed.': 'បានឈប់តាមដានស្តុករួចរាល់។',
    'No products tracked yet. Click "Track Product" to select a product and set its stock quantity and alert threshold.': 'មិនទាន់មានទំនិញត្រូវបានតាមដានទេ។ ចុច "តាមដានទំនិញ" ដើម្បីជ្រើសរើសទំនិញ និងកំណត់ស្តុក។',
    'No tracked items match your filter.': 'រកមិនឃើញមុខស្តុកដែលត្រូវនឹងការស្វែងរកទេ។',
    'Filter history by product, note, or user...': 'ស្វែងរកប្រវត្តិតាមទំនិញ កំណត់ចំណាំ ឬអ្នកកែ...',
    'All Actions': 'សកម្មភាពទាំងអស់',
    'Initial': 'ដំបូង',
    'Set Total': 'កំណត់សរុប',
    'Sale': 'ការលក់',
    'Adjustment': 'កែតម្រូវ',
    'DATE / TIME': 'កាលបរិច្ឆេទ / ម៉ោង',
    'PRODUCT': 'ទំនិញ',
    'CHANGE': 'ផ្លាស់ប្តូរ',
    'PREVIOUS -> NEW': 'ចាស់ -> ថ្មី',
    'NOTE': 'កំណត់ចំណាំ',
    'UPDATED BY': 'កែប្រែដោយ',
    'No stock updates recorded yet.': 'មិនទាន់មានកំណត់ត្រាផ្លាស់ប្តូរស្តុកនៅឡើយទេ។',
    'STEP 1 · STOCK SETUP': 'ជំហានទី ១ · កំណត់ស្តុក',
    'Edit Stock Settings': 'កែការកំណត់ស្តុក',
    'Select Product & Set Stock': 'ជ្រើសរើសទំនិញ និងកំណត់ស្តុក',
    'From Product List': 'ពីបញ្ជីទំនិញ',
    'Custom Item / Ingredient': 'មុខទំនិញ / វត្ថុធាតុដើម',
    'Search products by name, category, or barcode...': 'ស្វែងរកទំនិញតាមឈ្មោះ ប្រភេទ ឬបាកូដ...',
    'Tracked — Restock': 'បានតាមដាន — បន្ថែមស្តុក',
    'Selected': 'បានជ្រើស',
    'Select': 'ជ្រើសរើស',
    'No products match your search.': 'រកមិនឃើញទំនិញដែលត្រូវនឹងការស្វែងរកទេ។',
    'Product / Item Name': 'ឈ្មោះទំនិញ / មុខទំនិញ',
    'Select a product above or type a name': 'ជ្រើសរើសទំនិញខាងលើ ឬវាយឈ្មោះ',
    'Current Stock Quantity': 'បរិមាណស្តុកបច្ចុប្បន្ន',
    'Low Stock Alert Threshold': 'កម្រិតជូនដំណឹងពេលស្តុកទាប',
    'SKU / Barcode (optional)': 'កូដ SKU / បាកូដ (មិនបាច់ក៏បាន)',
    'Note (optional)': 'កំណត់ចំណាំ (មិនបាច់ក៏បាន)',
    'e.g., Opening stock count': 'ឧទាហរណ៍៖ ស្តុកដើមដំបូង',
    'Start Tracking': 'ចាប់ផ្តើមតាមដាន',
    'STEP 3 · RESTOCK & RESET ALERT': 'ជំហានទី ៣ · បន្ថែមស្តុក និងបិទការជូនដំណឹង',
    'Add Incoming Stock (+)': 'បន្ថែមស្តុកថ្មីចូល (+)',
    'Set Exact Total (=)': 'កំណត់ចំនួនសរុប (=)',
    'Incoming Quantity to Add': 'បរិមាណស្តុកដែលត្រូវបន្ថែម',
    'New Total Quantity': 'បរិមាណសរុបថ្មី',
    'e.g., Supplier delivery #12': 'ឧទាហរណ៍៖ ការដឹកជញ្ជូនពីអ្នកផ្គត់ផ្គង់ #12',
    'Stock Balance': 'សមតុល្យស្តុក',
    'Alert will auto-reset when saved!': 'ការជូនដំណឹងនឹងបិទដោយស្វ័យប្រវត្តិពេលរក្សាទុក!',
    'Still at or below threshold — Low Stock Alert remains active.': 'នៅទាបជាង ឬស្មើកម្រិតជូនដំណឹង — ការជូនដំណឹងនៅតែសកម្ម។',
    'Stock is healthy above alert threshold.': 'ស្តុកគ្រប់គ្រាន់លើសពីកម្រិតជូនដំណឹង។',
    'Update Stock': 'ធ្វើបច្ចុប្បន្នភាពស្តុក',
    'Stock updated. Low stock alert cleared!': 'បានធ្វើបច្ចុប្បន្នភាពស្តុក។ បានបិទការជូនដំណឹងស្តុកទាប!',
    'Restocked & Low Stock Alert cleared!': 'បានបន្ថែមស្តុក និងបិទការជូនដំណឹងស្តុកទាប!',
    'Stock updated, still at or below alert threshold.': 'បានធ្វើបច្ចុប្បន្នភាពស្តុក ប៉ុន្តែនៅទាបជាង ឬស្មើកម្រិតជូនដំណឹង។',
    'Stock updated successfully.': 'បានធ្វើបច្ចុប្បន្នភាពស្តុកដោយជោគជ័យ។',
    'Stock saved with an active Low Stock Alert.': 'បានរក្សាទុកស្តុកជាមួយនឹងការជូនដំណឹងស្តុកទាប។',
    'Product is now tracked in Stock Management.': 'ទំនិញត្រូវបានដាក់ឱ្យតាមដានក្នុងប្រព័ន្ធស្តុកហើយ។',
    'Low stock alert': 'ការជូនដំណឹងស្តុកទាប',
    'Stock item deleted.': 'បានលុបមុខស្តុក។',

    // Super Admin Console
    'MULTI-TENANT PLATFORM': 'វេទិកាពហុហាង',
    'Manage shops, Starter/Pro subscriptions, Telegram daily reports, and platform health.': 'គ្រប់គ្រងហាង គម្រោង Starter/Pro របាយការណ៍ Telegram ប្រចាំថ្ងៃ និងដំណើរការវេទិកា។',
    'Refresh': 'ផ្ទុកឡើងវិញ',
    'New Shop': 'បន្ថែមហាងថ្មី',
    'TOTAL SHOPS': 'ហាងសរុប',
    'ACTIVE SHOPS': 'ហាងកំពុងដំណើរការ',
    'suspended': 'បានផ្អាក',
    'EXPIRING SOON': 'ជិតផុតកំណត់',
    'already expired': 'បានផុតកំណត់ហើយ',
    'across all shops': 'ទូទាំងគ្រប់ហាង',
    'Shops': 'ហាង',
    'Telegram Logs': 'កំណត់ហេតុ Telegram',
    'Audit Logs': 'កំណត់ហេតុសកម្មភាព',
    'Search shop name, slug, or admin email...': 'ស្វែងរកឈ្មោះហាង slug ឬអ៊ីមែលអ្នកគ្រប់គ្រង...',
    'All Plans': 'គ្រប់គម្រោង',
    'All Status': 'គ្រប់ស្ថានភាព',
    'Suspended': 'បានផ្អាក',
    'Expired': 'ផុតកំណត់',
    'SHOP': 'ហាង',
    'PLAN': 'គម្រោង',
    'EXPIRES': 'ផុតកំណត់',
    'ADMIN': 'អ្នកគ្រប់គ្រង',
    'TELEGRAM': 'Telegram',
    'Never': 'មិនផុតកំណត់',
    'On': 'បើក',
    'Off': 'បិទ',
    'Open shop for support': 'បើកហាងដើម្បីជួយគាំទ្រ',
    'Test Telegram Report': 'សាកល្បងផ្ញើរបាយការណ៍ Telegram',
    'Edit shop': 'កែសម្រួលហាង',
    'Suspend shop': 'ផ្អាកហាង',
    'No shops match your filter.': 'គ្មានហាងត្រូវនឹងតម្រងទេ។',
    'DATE': 'កាលបរិច្ឆេទ',
    'SENT AT': 'ផ្ញើនៅម៉ោង',
    'ERROR / NOTE': 'កំហុស / ចំណាំ',
    'Delivered': 'បានផ្ញើជោគជ័យ',
    'No Telegram daily reports have been sent yet.': 'មិនទាន់មានរបាយការណ៍ Telegram ប្រចាំថ្ងៃត្រូវបានផ្ញើទេ។',
    'ACTION': 'សកម្មភាព',
    'ACTOR': 'អ្នកធ្វើ',
    'IP': 'អាសយដ្ឋាន IP',
    'Platform': 'វេទិកា',
    'No audit events recorded yet.': 'មិនទាន់មានកំណត់ហេតុសកម្មភាពទេ។',
    'ONBOARD TENANT': 'បង្កើតហាងថ្មី',
    'UPDATE TENANT': 'កែសម្រួលហាង',
    'Create New Shop': 'បង្កើតហាងថ្មី',
    'Shop Name': 'ឈ្មោះហាង',
    'Slug (URL /m/{slug})': 'Slug (URL /m/{slug})',
    'Plan': 'គម្រោង',
    'Expires On (optional)': 'ថ្ងៃផុតកំណត់ (មិនបាច់ក៏បាន)',
    'Logo URL (optional)': 'តំណភ្ជាប់ឡូហ្គោ URL (មិនបាច់ក៏បាន)',
    'Tax Rate (%)': 'អត្រាពន្ធ (%)',
    'Exchange Rate (KHR / 1 USD)': 'អត្រាប្តូរប្រាក់ (រៀល / 1 ដុល្លារ)',
    'Telegram Chat ID (Pro Daily Report)': 'Telegram Chat ID (របាយការណ៍ប្រចាំថ្ងៃ Pro)',
    'Enable daily Telegram sales report at 22:00 (Asia/Phnom_Penh)': 'បើករបាយការណ៍លក់ Telegram ប្រចាំថ្ងៃម៉ោង 22:00 (ភ្នំពេញ)',
    'Initial Shop Admin Account': 'គណនីអ្នកគ្រប់គ្រងហាងដំបូង',
    'Admin Name': 'ឈ្មោះអ្នកគ្រប់គ្រង',
    'Admin Email': 'អ៊ីមែលអ្នកគ្រប់គ្រង',
    'Admin Initial Password': 'ពាក្យសម្ងាត់ដំបូង',
    'Create Shop & Admin': 'បង្កើតហាង និងអ្នកគ្រប់គ្រង',
    'Save Changes': 'រក្សាទុកការផ្លាស់ប្តូរ',
    'Shop and initial admin account created.': 'បានបង្កើតហាង និងគណនីអ្នកគ្រប់គ្រងដំបូង។',
    'Shop updated successfully.': 'បានធ្វើបច្ចុប្បន្នភាពហាងដោយជោគជ័យ។',
    'Shop suspended.': 'បានផ្អាកហាង។',
    'Shop Admin Account': 'គណនីអ្នកគ្រប់គ្រងហាង',
    'New Admin Password': 'ពាក្យសម្ងាត់អ្នកគ្រប់គ្រងថ្មី',
    'No admin account yet — enter email and password to create one.': 'មិនទាន់មានគណនីអ្នកគ្រប់គ្រងទេ — សូមបញ្ចូលអ៊ីមែល និងពាក្យសម្ងាត់ដើម្បីបង្កើត។',
    'Unable to load platform data.': 'មិនអាចផ្ទុកទិន្នន័យវេទិកាបានទេ។',
    'Could not save shop.': 'មិនអាចរក្សាទុកហាងបានទេ។',
    'Could not suspend shop.': 'មិនអាចផ្អាកហាងបានទេ។',
    'Suspend': 'ផ្អាក',
    'and sign out its staff?': 'ហើយចាកចេញបុគ្គលិកទាំងអស់មែនទេ?',
    'Telegram test sent for': 'បានផ្ញើសារសាកល្បង Telegram សម្រាប់',
    'Telegram test failed.': 'ការសាកល្បង Telegram បានបរាជ័យ។',
    'System': 'ប្រព័ន្ធ',
    'admin': 'អ្នកគ្រប់គ្រង',
    'cashier': 'អ្នកគិតលុយ',
    'Clear Login': 'ជម្រះការចូល',
    'Clear all logins': 'ជម្រះការចូលគ្រប់ហាង',
    'Print Report': 'បោះពុម្ពរបាយការណ៍',
    'Start Date': 'ថ្ងៃចាប់ផ្តើម',
    'Finish Date': 'ថ្ងៃបញ្ចប់',
    'All Shops': 'គ្រប់ហាង',
    'Event Type': 'ប្រភេទសកម្មភាព',
    'All Events': 'សកម្មភាពទាំងអស់',
    'All Logins': 'ការចូលប្រព័ន្ធទាំងអស់',
    'Login Success': 'ចូលបានជោគជ័យ',
    'Login Errors': 'ចូលបរាជ័យ / កំហុស',
    'Reset filters': 'កំណត់តម្រងឡើងវិញ',
    'TOTAL RECORDS': 'កំណត់ត្រាសរុប',
    'TOTAL LOGINS': 'ការចូលសរុប',
    'SUCCESS (NO ERROR)': 'ជោគជ័យ (គ្មានកំហុស)',
    'ERROR / FAILED': 'បរាជ័យ / កំហុស',
    'Success': 'ជោគជ័យ',
    'Error': 'កំហុស',
    'Info': 'ព័ត៌មាន',
    'Date Range': 'ចន្លោះកាលបរិច្ឆេទ',
    'All dates': 'គ្រប់កាលបរិច្ឆេទ',
    'Generated': 'បង្កើតនៅ',
    'Report Summary': 'សេចក្តីសង្ខេបរបាយការណ៍',
    'Login & Activity Report': 'របាយការណ៍ការចូលប្រព័ន្ធ និងសកម្មភាព',
    'No.': 'ល.រ',
    'Clear all active logins for': 'ជម្រះការចូលទាំងអស់សម្រាប់',
    'Every user in this shop must sign in again.': 'អ្នកប្រើប្រាស់គ្រប់រូបក្នុងហាងនេះត្រូវចូលប្រព័ន្ធម្តងទៀត។',
    'Cleared logins for': 'បានជម្រះការចូលសម្រាប់',
    'sessions': 'វគ្គចូល',
    'Clear all active logins for EVERY shop? All shop admins and cashiers must sign in again (you will stay signed in).': 'តើអ្នកចង់ជម្រះការចូលទាំងអស់សម្រាប់គ្រប់ហាងមែនទេ? អ្នកគ្រប់គ្រង និងអ្នកគិតលុយទាំងអស់ត្រូវចូលម្តងទៀត (អ្នកនឹងនៅតែចូលជាធម្មតា)។',
    'All shop logins cleared': 'បានជម្រះការចូលគ្រប់ហាងទាំងអស់',
    'Could not clear logins.': 'មិនអាចជម្រះការចូលបានទេ។',
    'Finish date must be on or after start date.': 'ថ្ងៃបញ្ចប់ត្រូវតែធំជាង ឬស្មើថ្ងៃចាប់ផ្តើម។',
    'Showing the newest': 'កំពុងបង្ហាញថ្មីបំផុត',
    'of': 'ក្នុងចំណោម',
    'records': 'កំណត់ត្រា',

    // Profiles & Settings
    'PLATFORM OWNER': 'ម្ចាស់វេទិកា',
    'Super Admin Profile & Settings': 'គណនី និងការកំណត់អ្នកគ្រប់គ្រងកំពូល',
    'Update your credentials and global SaaS platform defaults.': 'ធ្វើបច្ចុប្បន្នភាពព័ត៌មានចូលគណនី និងការកំណត់ទូទៅរបស់វេទិកា។',
    'Account Security': 'សុវត្ថិភាពគណនី',
    'Full Name': 'ឈ្មោះពេញ',
    'Change Password (optional)': 'ប្តូរពាក្យសម្ងាត់ (មិនបាច់ក៏បាន)',
    'Current Password': 'ពាក្យសម្ងាត់បច្ចុប្បន្ន',
    'New Password': 'ពាក្យសម្ងាត់ថ្មី',
    'Confirm New Password': 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី',
    'Save Profile': 'រក្សាទុកគណនី',
    'Platform Defaults': 'ការកំណត់លំនាំដើមវេទិកា',
    'Platform Name': 'ឈ្មោះវេទិកា',
    'Support Contact (Phone / Telegram)': 'ទំនាក់ទំនងជំនួយ (ទូរស័ព្ទ / Telegram)',
    'Default Trial Days': 'ចំនួនថ្ងៃសាកល្បងលំនាំដើម',
    'Telegram Bot Token': 'Token បូត Telegram',
    'Configured via server env': 'បានកំណត់តាម server env',
    'Not configured (set TELEGRAM_BOT_TOKEN on Railway)': 'មិនទាន់កំណត់ (សូមកំណត់ TELEGRAM_BOT_TOKEN លើ Railway)',
    'Save Platform Settings': 'រក្សាទុកការកំណត់វេទិកា',
    'Super Admin profile updated.': 'បានធ្វើបច្ចុប្បន្នភាពគណនីអ្នកគ្រប់គ្រងកំពូល។',
    'Platform settings saved.': 'បានរក្សាទុកការកំណត់វេទិកា។',
    'Home Screen & App Logo': 'ឡូហ្គោកម្មវិធី និងអេក្រង់ដើម',
    'Shown when users add this app to their home screen on iPhone, Android, or Desktop.': 'បង្ហាញនៅពេលអ្នកប្រើបន្ថែមកម្មវិធីនេះទៅអេក្រង់ដើមលើ iPhone, Android ឬកុំព្យូទ័រ។',
    'App Icon (PNG, JPG, WebP)': 'រូបសញ្ញាកម្មវិធី (PNG, JPG, WebP)',
    'Use a square image (512×512 recommended, max 4 MB). Automatically sized for iPhone, Android, and Desktop.': 'សូមប្រើរូបភាពការេ (ណែនាំ 512×512, អតិបរមា 4 MB)។ កែទំហំដោយស្វ័យប្រវត្តិសម្រាប់ iPhone, Android និងកុំព្យូទ័រ។',
    'Reset Default': 'កំណត់លំនាំដើម',
    'Home Screen Logo URL (optional)': 'តំណភ្ជាប់ឡូហ្គោអេក្រង់ដើម URL (មិនបាច់ក៏បាន)',
    'Home Screen Short Name (max 12 chars)': 'ឈ្មោះខ្លីលើអេក្រង់ដើម (អតិបរមា 12 តួអក្សរ)',
    'Short labels prevent "..." truncation under the icon on iPhone and Android.': 'ឈ្មោះខ្លីជួយកុំឱ្យកាត់ជា "..." នៅក្រោមរូបតំណាងលើ iPhone និង Android។',
    'Theme Color': 'ពណ៌ស្បែក (Theme)',
    'Icon Background Color': 'ពណ៌ផ្ទៃខាងក្រោយរូបតំណាង',
    'Home screen icon previews': 'មើលរូបតំណាងអេក្រង់ដើមជាមុន',
    'iPhone': 'iPhone',
    'Android': 'Android',
    'Desktop': 'កុំព្យូទ័រ',
    'Tab / Dock': 'Tab / Dock',
    'Home screen logo updated.': 'បានធ្វើបច្ចុប្បន្នភាពឡូហ្គោអេក្រង់ដើមរួចរាល់។',
    'Home screen logo reset to default.': 'បានកំណត់ឡូហ្គោអេក្រង់ដើមទៅលំនាំដើមវិញ។',
    'Could not upload home screen logo.': 'មិនអាចបង្ហោះឡូហ្គោអេក្រង់ដើមបានទេ។',
    'Could not remove home screen logo.': 'មិនអាចលុបឡូហ្គោអេក្រង់ដើមបានទេ។',
    'Install App': 'ដំឡើងកម្មវិធី',
    'Add to Home Screen': 'បន្ថែមទៅអេក្រង់ដើម',
    'IPHONE & IPAD': 'IPHONE & IPAD',
    'Tap the Share button in Safari.': 'ចុចប៊ូតុង Share ក្នុង Safari។',
    'Scroll down and tap Add to Home Screen.': 'អូសចុះក្រោម ហើយចុច Add to Home Screen។',
    'SHOP ADMIN': 'អ្នកគ្រប់គ្រងហាង',
    'Profile & Shop Branding': 'គណនី និងអត្តសញ្ញាណហាង',
    'Manage your admin credentials, shop identity, tax/exchange rate, and daily reports.': 'គ្រប់គ្រងគណនី ឈ្មោះ/ឡូហ្គោហាង អត្រាពន្ធ/ប្តូរប្រាក់ និងរបាយការណ៍ប្រចាំថ្ងៃ។',
    'Admin Account': 'គណនីអ្នកគ្រប់គ្រង',
    'Shop Settings': 'ការកំណត់ហាង',
    'Logo URL': 'តំណភ្ជាប់ឡូហ្គោ URL',
    'Exchange Rate (KHR)': 'អត្រាប្តូរប្រាក់ (រៀល)',
    'Telegram Daily Report (22:00 ICT)': 'របាយការណ៍ Telegram ប្រចាំថ្ងៃ (22:00)',
    'Telegram Chat ID': 'Telegram Chat ID',
    'Send automatic daily summary every night at 22:00': 'ផ្ញើរបាយការណ៍សង្ខេបប្រចាំថ្ងៃដោយស្វ័យប្រវត្តិម៉ោង 22:00',
    'Upgrade to Pro to enable automated Telegram daily sales reports.': 'ដំឡើងទៅគម្រោង Pro ដើម្បីបើករបាយការណ៍លក់ Telegram ប្រចាំថ្ងៃដោយស្វ័យប្រវត្តិ។',
    'See Pro Features': 'មើលមុខងារ Pro',
    'Save Shop Settings': 'រក្សាទុកការកំណត់ហាង',
    'Shop branding and settings saved.': 'បានរក្សាទុកព័ត៌មាន និងការកំណត់ហាង។',
    'CASHIER ACCOUNT': 'គណនីអ្នកគិតលុយ',
    'View your account details and update your password.': 'មើលព័ត៌មានគណនី និងប្តូរពាក្យសម្ងាត់របស់អ្នក។',
    'Account Information': 'ព័ត៌មានគណនី',
    'Shop': 'ហាង',
    'Contact your shop admin if your name or email needs to be changed.': 'សូមទាក់ទងអ្នកគ្រប់គ្រងហាង ប្រសិនបើអ្នកចង់ផ្លាស់ប្តូរឈ្មោះ ឬអ៊ីមែល។',
    'Change Password': 'ប្តូរពាក្យសម្ងាត់',
    'Updating...': 'កំពុងធ្វើបច្ចុប្បន្នភាព...',
    'Update Password': 'ធ្វើបច្ចុប្បន្នភាពពាក្យសម្ងាត់',
    'New passwords do not match.': 'ពាក្យសម្ងាត់ថ្មីមិនត្រូវគ្នាទេ។',
    'Your password has been updated.': 'ពាក្យសម្ងាត់របស់អ្នកត្រូវបានធ្វើបច្ចុប្បន្នភាព។',

    // Upgrade Prompt Modal & Public Tenant Menu
    'PLAN UPGRADE REQUIRED': 'ត្រូវការដំឡើងគម្រោង',
    'Upgrade to Pro Plan': 'ដំឡើងទៅគម្រោង Pro',
    'This feature is available exclusively on the Pro plan. Contact your platform administrator to upgrade your shop subscription.': 'មុខងារនេះមានសម្រាប់តែគម្រោង Pro ប៉ុណ្ណោះ។ សូមទាក់ទងអ្នកគ្រប់គ្រងវេទិកាដើម្បីដំឡើងគម្រោងរបស់អ្នក។',
    'Starter (Current)': 'Starter (បច្ចុប្បន្ន)',
    'POS & Receipt Printing': 'ប្រព័ន្ធលក់ POS និងបោះពុម្ពវិក្កយបត្រ',
    'Public QR Menu + Review': 'ម៉ឺនុយ QR សាធារណៈ',
    'Products, Categories & Slides': 'ផលិតផល ប្រភេទ និងស្លាយ',
    'Admin & Cashier Roles': 'តួនាទីអ្នកគ្រប់គ្រង និងអ្នកគិតលុយ',
    'Pro Plan': 'គម្រោង Pro',
    'Everything in Starter': 'មុខងារទាំងអស់ក្នុង Starter',
    'Table QR Ordering (/m/{slug}?table=T01)': 'កម្ម៉ង់តាម QR តុ (/m/{slug}?table=T01)',
    'KHQR Auto-Verification Webhook': 'ផ្ទៀងផ្ទាត់ KHQR ដោយស្វ័យប្រវត្តិ',
    'Telegram Daily Sales Report (22:00 ICT)': 'របាយការណ៍លក់ Telegram ប្រចាំថ្ងៃ (22:00)',
    'Inventory & Low-Stock Alerts': 'គ្រប់គ្រងស្តុក និងជូនដំណឹងពេលជិតអស់',
    'Got it': 'យល់ព្រម',
    'Loading menu...': 'កំពុងផ្ទុកម៉ឺនុយ...',
    'Shop not found': 'រកមិនឃើញហាងទេ',
    'Menu temporarily unavailable': 'ម៉ឺនុយមិនអាចប្រើបានបណ្តោះអាសន្ន',
    'Table': 'តុ',
    'Back to menu': 'ត្រឡប់ទៅម៉ឺនុយ',
    'Table QR ordering is a Pro feature. Please show your selected items to the cashier to order.': 'ការកម្ម៉ង់តាម QR តុ គឺជាមុខងារ Pro។ សូមបង្ហាញមុខទំនិញដែលអ្នកជ្រើសទៅអ្នកគិតលុយ។',
    'Phone (optional)': 'លេខទូរស័ព្ទ (មិនបាច់ក៏បាន)',
    'Placing order...': 'កំពុងផ្ញើការបញ្ជាទិញ...',
    'Send Order': 'ផ្ញើការបញ្ជាទិញ',

    // Logo, profile photo upload & centralized Bot Service
    'Profile Photo': 'រូបថតប្រវត្តិរូប',
    'Photo URL (optional)': 'តំណភ្ជាប់រូបថត URL (មិនបាច់ក៏បាន)',
    'Upload Photo': 'បង្ហោះរូបថត',
    'Remove': 'លុបចេញ',
    'Shop Logo': 'ឡូហ្គោហាង',
    'Upload Logo': 'បង្ហោះឡូហ្គោ',
    'Remove Logo': 'លុបឡូហ្គោ',
    'Shop logo uploaded.': 'បានបង្ហោះឡូហ្គោហាងរួចរាល់។',
    'Shop logo removed.': 'បានលុបឡូហ្គោហាងរួចរាល់។',
    'Upload JPG, PNG, or WebP (max 2 MB) or paste an image link below.': 'បង្ហោះរូប JPG, PNG ឬ WebP (អតិបរមា 2 MB) ឬដាក់តំណភ្ជាប់រូបភាពខាងក្រោម។',
    'Upload JPG, PNG, or WebP (max 2 MB) or enter a Logo URL.': 'បង្ហោះរូប JPG, PNG ឬ WebP (អតិបរមា 2 MB) ឬបញ្ចូលតំណភ្ជាប់ឡូហ្គោ URL។',
    'Please enter a valid http(s):// or /storage/ image URL.': 'សូមបញ្ចូលតំណភ្ជាប់រូបភាព http(s):// ឬ /storage/ ដែលត្រឹមត្រូវ។',
    'Bot Service': 'សេវាកម្មបូត',
    'BOT SERVICE': 'សេវាកម្មបូត',
    'Platform Default Bot': 'បូតលំនាំដើមរបស់វេទិកា',
    'Bot Token': 'Token បូត',
    'Bot Username': 'ឈ្មោះអ្នកប្រើបូត',
    'Bot ID': 'លេខសម្គាល់បូត (ID)',
    'Configure Bot': 'កំណត់បូត',
    'Save Bot': 'រក្សាទុកបូត',
    'Verify': 'ផ្ទៀងផ្ទាត់',
    'Verify Bot': 'ផ្ទៀងផ្ទាត់បូត',
    'Verify with Telegram': 'ផ្ទៀងផ្ទាត់ជាមួយ Telegram',
    'Bot verified': 'បានផ្ទៀងផ្ទាត់បូត',
    'Bot verified.': 'បានផ្ទៀងផ្ទាត់បូតរួចរាល់។',
    'Bot Ready': 'បូតរួចរាល់',
    'Ready': 'រួចរាល់',
    'Waiting for Super Admin': 'រង់ចាំអ្នកគ្រប់គ្រងកំពូល',
    'Managed by Super Admin. Shop admins cannot change bot settings.': 'គ្រប់គ្រងដោយអ្នកគ្រប់គ្រងកំពូល។ ម្ចាស់ហាងមិនអាចកែប្រែការកំណត់បូតបានទេ។',
    'Managed by Super Admin. Shop admins cannot change shop name or logo.': 'គ្រប់គ្រងដោយអ្នកគ្រប់គ្រងកំពូល។ ម្ចាស់ហាងមិនអាចកែប្រែឈ្មោះ ឬឡូហ្គោហាងបានទេ។',
    'Managed by Super Admin. Shop admins cannot change online ordering or OTP settings.': 'គ្រប់គ្រងដោយអ្នកគ្រប់គ្រងកំពូល។ ម្ចាស់ហាងមិនអាចកែប្រែការបញ្ជាទិញអនឡាញ ឬ OTP បានទេ។',
    'Managed by Super Admin. Shop admins cannot change customer bot settings.': 'គ្រប់គ្រងដោយអ្នកគ្រប់គ្រងកំពូល។ ម្ចាស់ហាងមិនអាចកែប្រែការកំណត់បូតម៉ឺនុយអតិថិជនបានទេ។',
    'Upgrade to Pro to enable the Customer Menu & Telegram Bot.': 'ដំឡើងទៅកញ្ចប់ Pro ដើម្បីបើកម៉ឺនុយអតិថិជន និង Telegram Bot។',
    'Bot Status': 'ស្ថានភាពបូត',
    'Upgrade to Pro to enable public online ordering and phone OTP verification.': 'ដំឡើងទៅកញ្ចប់ Pro ដើម្បីបើកការបញ្ជាទិញអនឡាញសាធារណៈ និងការផ្ទៀងផ្ទាត់ OTP។',
    'Available on Pro plan only. Switch this shop to Pro to enable public online ordering and OTP verification.': 'មានតែនៅលើកញ្ចប់ Pro ប៉ុណ្ណោះ។ ប្តូរហាងនេះទៅ Pro ដើម្បីបើកការបញ្ជាទិញអនឡាញសាធារណៈ និង OTP។',
    'Pro Only': 'សម្រាប់ Pro ប៉ុណ្ណោះ',
    'Guest Orders': 'ការបញ្ជាទិញភ្ញៀវ',
    'Phone OTP': 'OTP ទូរស័ព្ទ',
    'Channel': 'មធ្យោបាយ',
    'Shop settings saved.': 'បានរក្សាទុកការកំណត់ហាងរួចរាល់។',
    'Your Telegram bot is waiting for Super Admin activation.': 'បូត Telegram របស់អ្នកកំពុងរង់ចាំអ្នកគ្រប់គ្រងកំពូលបើកដំណើរការ។',
    'No Telegram bot assigned yet.': 'មិនទាន់មានបូត Telegram ត្រូវបានកំណត់ទេ។',
    'Custom Token': 'Token ផ្ទាល់ខ្លួន',
    'Default Bot': 'បូតលំនាំដើម',
    'Missing': 'ខ្វះ',
    'TOKEN SOURCE': 'ប្រភព Token',
    'BOT USERNAME / ID': 'ឈ្មោះបូត / ID',
    'CHAT ID': 'លេខសម្គាល់ Chat ID',
    'DAILY REPORT': 'របាយការណ៍ប្រចាំថ្ងៃ',
    'Daily Report': 'របាយការណ៍ប្រចាំថ្ងៃ',
    'Edit in Owner Profile': 'កែក្នុងប្រវត្តិរូបម្ចាស់វេទិកា',
    'Remove saved custom bot token': 'លុប Token បូតផ្ទាល់ខ្លួនដែលបានរក្សាទុក',
    'Remove dedicated bot token (use platform default)': 'លុប Token បូតផ្ទាល់ខ្លួន (ប្រើបូតលំនាំដើម)',
    'Bot Ready (allow this shop to use the configured Telegram bot)': 'បូតរួចរាល់ (អនុញ្ញាតឱ្យហាងនេះប្រើបូត Telegram)',
    'Telegram Bot Service (Super Admin Only)': 'សេវាកម្មបូត Telegram (អ្នកគ្រប់គ្រងកំពូលប៉ុណ្ណោះ)',
    'Bot Token (optional — blank uses saved or platform default)': 'Token បូត (មិនបាច់ក៏បាន — ទុកទំនេរដើម្បីប្រើ Token ចាស់ ឬលំនាំដើម)',
    'Fallback bot used by shops that do not have their own dedicated bot token.': 'បូតបម្រុងសម្រាប់ហាងដែលមិនទាន់មាន Token បូតផ្ទាល់ខ្លួន។',
    'Shops without a dedicated bot token will fall back to this bot when enabled.': 'ហាងដែលគ្មាន Token បូតផ្ទាល់ខ្លួន នឹងប្រើបូតនេះពេលបើកដំណើរការ។',
    'Shop bot settings saved.': 'បានរក្សាទុកការកំណត់បូតហាងរួចរាល់។',
    'Bot settings saved.': 'បានរក្សាទុកការកំណត់បូតរួចរាល់។',
    'No global username set': 'មិនទាន់កំណត់ឈ្មោះបូតសកល',
    'No shops yet.': 'មិនទាន់មានហាងនៅឡើយទេ។',

    // Customer Menu Bot & Menu Hub QR
    'CUSTOMER MENU BOT': 'បូតម៉ឺនុយអតិថិជន',
    'Customer Menu & Telegram Bot': 'ម៉ឺនុយអតិថិជន និង Telegram Bot',
    'Manage your own customer Telegram bot for no-login menu browsing, join alerts, and sending invoices by phone number.': 'គ្រប់គ្រងបូត Telegram ផ្ទាល់ខ្លួនរបស់ហាងសម្រាប់អតិថិជនមើលម៉ឺនុយដោយមិនបាច់ចូលគណនី ទទួលដំណឹងពេលមានអតិថិជនថ្មី និងផ្ញើវិក្កយបត្រតាមលេខទូរស័ព្ទ។',
    'Customer Bot Token': 'Token បូតអតិថិជន',
    'Saved (enter new token to replace)': 'បានរក្សាទុក (បញ្ចូល Token ថ្មីដើម្បីប្ដូរ)',
    'Token stored securely and never shown again.': 'Token ត្រូវបានរក្សាទុកដោយសុវត្ថិភាព និងមិនបង្ហាញម្ដងទៀតទេ។',
    'Separate from the Super Admin daily report bot.': 'ដាច់ដោយឡែកពីបូតរបាយការណ៍ប្រចាំថ្ងៃរបស់អ្នកគ្រប់គ្រងកំពូល។',
    'Admin Alert Chat ID': 'Chat ID សម្រាប់ទទួលដំណឹងអតិថិជនថ្មី',
    'Receive an alert in Telegram when a new customer joins this bot.': 'ទទួលដំណឹងតាម Telegram ពេលមានអតិថិជនថ្មីចូលរួមបូតនេះ។',
    'Enable customer menu bot': 'បើកដំណើរការបូតម៉ឺនុយអតិថិជន',
    'Not Ready': 'មិនទាន់រួចរាល់',
    'Verify': 'ផ្ទៀងផ្ទាត់',
    'Verifying...': 'កំពុងផ្ទៀងផ្ទាត់...',
    'Set Webhook': 'ភ្ជាប់ Webhook',
    'Connecting...': 'កំពុងភ្ជាប់...',
    'Syncing...': 'កំពុងធ្វើសមកាលកម្ម...',
    'Remove Token': 'លុប Token',
    'MENU & BOT QR': 'QR ម៉ឺនុយ និងបូត',
    'Open page': 'បើកទំព័រ',
    'Customers scan this QR to open a landing page with two options: Online Menu and Telegram Bot.': 'អតិថិជនស្កេន QR នេះដើម្បីបើកទំព័រដែលមានជម្រើសពីរ៖ ម៉ឺនុយអនឡាញ និង Telegram Bot។',
    'Share': 'ចែករំលែក',
    'Joined customers': 'អតិថិជនដែលបានចូលរួម',
    'No customers have joined this bot yet.': 'មិនទាន់មានអតិថិជនចូលរួមបូតនេះនៅឡើយទេ។',
    'No phone yet': 'មិនទាន់មានលេខទូរស័ព្ទ',
    'Public Menu Website URL': 'តំណគេហទំព័រម៉ឺនុយសាធារណៈ',
    'The link customers open when they tap Open Online Menu inside your Telegram bot.': 'តំណដែលអតិថិជននឹងបើកពេលចុច «បើកម៉ឺនុយអនឡាញ» ក្នុង Telegram Bot របស់អ្នក។',
    'Retry': 'ព្យាយាមម្ដងទៀត',
    'Show token': 'បង្ហាញ Token',
    'Hide token': 'លាក់ Token',
    'NO LOGIN REQUIRED': 'មិនបាច់ចូលគណនី',
    'Choose how you would like to view our menu.': 'ជ្រើសរើសវិធីដែលអ្នកចង់មើលម៉ឺនុយរបស់យើង។',
    'Open Menu Online': 'បើកម៉ឺនុយអនឡាញ',
    'View menu in your browser': 'មើលម៉ឺនុយតាមកម្មវិធីរុករក',
    'Open Menu on Telegram Bot': 'បើកម៉ឺនុយលើ Telegram Bot',
    'Get invoices on Telegram': 'ទទួលវិក្កយបត្រតាម Telegram',
    'Telegram menu bot is not set up yet.': 'បូតម៉ឺនុយ Telegram មិនទាន់បានកំណត់នៅឡើយទេ។',
    'Scan to open our Online Menu or Telegram Bot': 'ស្កេនដើម្បីបើកម៉ឺនុយអនឡាញ ឬ Telegram Bot',
    '1. Open Menu Online': '១. បើកម៉ឺនុយអនឡាញ',
    '2. Open Menu on Telegram Bot': '២. បើកម៉ឺនុយលើ Telegram Bot',
    'PRINT POSTER': 'បោះពុម្ពផ្ទាំង QR',
    'Customer phone (Telegram invoice)': 'លេខទូរស័ព្ទអតិថិជន (ផ្ញើវិក្កយបត្រ Telegram)',
    'Checking bot...': 'កំពុងពិនិត្យបូត...',
    'Joined bot': 'បានចូលរួមបូត',
    'Not in bot yet': 'មិនទាន់ចូលរួមបូតនៅឡើយ',
    'Send invoice to Telegram bot': 'ផ្ញើវិក្កយបត្រទៅ Telegram Bot',
    'Send invoice to customer Telegram bot': 'ផ្ញើវិក្កយបត្រទៅ Telegram Bot របស់អតិថិជន',
    'Invoice sent to Telegram bot.': 'បានផ្ញើវិក្កយបត្រទៅ Telegram Bot រួចរាល់។',
    'Invoice sent to Telegram bot': 'បានផ្ញើវិក្កយបត្រទៅ Telegram Bot',
    'Sending...': 'កំពុងផ្ញើ...',
    'Menu QR link copied.': 'បានចម្លងតំណ QR ម៉ឺនុយរួចរាល់។',
    'Customer menu bot settings saved.': 'បានរក្សាទុកការកំណត់បូតម៉ឺនុយអតិថិជនរួចរាល់។',
    'Bot verified': 'បានផ្ទៀងផ្ទាត់បូតរួចរាល់',
    'Webhook connected for customer menu bot.': 'បានភ្ជាប់ Webhook សម្រាប់បូតម៉ឺនុយអតិថិជនរួចរាល់។',
    'New customers synced': 'បានទាញយកអតិថិជនថ្មី',
    'No new customers found yet.': 'មិនទាន់មានអតិថិជនថ្មីនៅឡើយទេ។',
    'Customer bot token removed.': 'បានលុប Token បូតអតិថិជនរួចរាល់។',

    // Guest Online Ordering, Delivery Location & Phone OTP
    'View-only menu. Please show your selected items to the cashier to order.': 'ម៉ឺនុយសម្រាប់មើលប៉ុណ្ណោះ។ សូមបង្ហាញមុខទំនិញដែលអ្នកជ្រើសទៅអ្នកគិតលុយដើម្បីបញ្ជាទិញ។',
    'Order Type': 'ប្រភេទការបញ្ជាទិញ',
    'Dine-in': 'ញ៉ាំនៅហាង',
    'Dine-in / Table': 'ញ៉ាំនៅហាង / តុ',
    'Pickup': 'មកយកផ្ទាល់',
    'Delivery': 'ដឹកជញ្ជូន',
    'Table Number (optional)': 'លេខតុ (មិនបាច់ក៏បាន)',
    'Customer Name': 'ឈ្មោះអតិថិជន',
    'Phone Number': 'លេខទូរស័ព្ទ',
    'Notes (optional)': 'កំណត់ចំណាំ (មិនបាច់ក៏បាន)',
    'Less ice, no sugar, call on arrival...': 'ទឹកកកតិច មិនដាក់ស្ករ តេមកពេលដល់...',
    'Delivery Address': 'អាសយដ្ឋានដឹកជញ្ជូន',
    'Street, building, landmark...': 'ផ្លូវ អគារ ចំណុចសម្គាល់...',
    'Use Current Location': 'ប្រើទីតាំងបច្ចុប្បន្ន',
    'Locating...': 'កំពុងស្វែងរកទីតាំង...',
    'GPS Location': 'ទីតាំង GPS',
    'Location is not supported by your browser.': 'កម្មវិធីរុករករបស់អ្នកមិនគាំទ្រទីតាំង GPS ទេ។',
    'Location permission denied. Please enter your address manually.': 'ត្រូវបានបដិសេធសិទ្ធិទីតាំង។ សូមបញ្ចូលអាសយដ្ឋានដោយដៃ។',
    'Could not get your location. Please enter your address manually.': 'មិនអាចទទួលបានទីតាំងទេ។ សូមបញ្ចូលអាសយដ្ឋានដោយដៃ។',
    'Verify Phone': 'ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ',
    'Phone verified': 'បានផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ',
    'Verified': 'បានផ្ទៀងផ្ទាត់',
    'Send Code': 'ផ្ញើលេខកូដ',
    'Resend Code': 'ផ្ញើលេខកូដម្តងទៀត',
    'Resend': 'ផ្ញើម្តងទៀត',
    'Sending...': 'កំពុងផ្ញើ...',
    '6-digit code': 'លេខកូដ ៦ ខ្ទង់',
    'Verifying...': 'កំពុងផ្ទៀងផ្ទាត់...',
    'Enter the 6-digit verification code.': 'សូមបញ្ចូលលេខកូដផ្ទៀងផ្ទាត់ ៦ ខ្ទង់។',
    'Please enter a valid phone number (8 to 15 digits).': 'សូមបញ្ចូលលេខទូរស័ព្ទឲ្យបានត្រឹមត្រូវ (៨ ដល់ ១៥ ខ្ទង់)។',
    'Verification code sent via Telegram.': 'លេខកូដផ្ទៀងផ្ទាត់ត្រូវបានផ្ញើតាម Telegram។',
    'Verification code sent via SMS.': 'លេខកូដផ្ទៀងផ្ទាត់ត្រូវបានផ្ញើតាម SMS។',
    'Phone number verified.': 'បានផ្ទៀងផ្ទាត់លេខទូរស័ព្ទជោគជ័យ។',
    'Invalid verification code.': 'លេខកូដផ្ទៀងផ្ទាត់មិនត្រឹមត្រូវទេ។',
    'Could not send verification code.': 'មិនអាចផ្ញើលេខកូដផ្ទៀងផ្ទាត់បានទេ។',
    'Please enter your name.': 'សូមបញ្ចូលឈ្មោះរបស់អ្នក។',
    'Please enter your phone number.': 'សូមបញ្ចូលលេខទូរស័ព្ទរបស់អ្នក។',
    'Please enter your delivery address.': 'សូមបញ្ចូលអាសយដ្ឋានដឹកជញ្ជូនរបស់អ្នក។',
    'Please verify your phone number first.': 'សូមផ្ទៀងផ្ទាត់លេខទូរស័ព្ទជាមុនសិន។',
    'Could not submit your order.': 'មិនអាចផ្ញើការបញ្ជាទិញបានទេ។',
    'Send Order to Café': 'ផ្ញើការបញ្ជាទិញទៅហាង',
    'pending': 'កំពុងរង់ចាំ',
    'Public Online Ordering & OTP': 'ការបញ្ជាទិញអនឡាញសាធារណៈ និង OTP',
    'Allow guest online orders on /m/{slug} (no login required)': 'អនុញ្ញាតឲ្យភ្ញៀវបញ្ជាទិញអនឡាញនៅ /m/{slug} (មិនបាច់ចូលគណនី)',
    'Require phone OTP verification before placing guest orders': 'តម្រូវឲ្យផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ OTP មុនពេលបញ្ជាទិញ',
    'OTP Delivery Channel': 'មធ្យោបាយផ្ញើលេខកូដ OTP',
    'None': 'គ្មាន',
    'SMS Webhook': 'SMS Webhook',
    'Telegram': 'Telegram',
    'PDF Report': 'របាយការណ៍ PDF',
    'Preparing PDF...': 'កំពុងរៀបចំ PDF...',
    'Send PDF to Telegram': 'ផ្ញើ PDF ទៅ Telegram',
    'Sending PDF...': 'កំពុងផ្ញើ PDF...',
    'Download PDF Report': 'ទាញយករបាយការណ៍ PDF',
    'Send PDF Report to Telegram': 'ផ្ញើរបាយការណ៍ PDF ទៅ Telegram',
    'PDF report downloaded.': 'បានទាញយករបាយការណ៍ PDF។',
    'Could not download PDF report.': 'មិនអាចទាញយករបាយការណ៍ PDF បានទេ។',
    'PDF sales report sent to Telegram.': 'បានផ្ញើរបាយការណ៍លក់ PDF ទៅ Telegram។',
    'Could not send PDF report to Telegram.': 'មិនអាចផ្ញើរបាយការណ៍ PDF ទៅ Telegram បានទេ។',
    'Telegram PDF report sent for': 'បានផ្ញើរបាយការណ៍ PDF ទៅ Telegram សម្រាប់',
    'Telegram PDF report failed.': 'ការផ្ញើរបាយការណ៍ PDF ទៅ Telegram បានបរាជ័យ។',
    'PDF report downloaded for': 'បានទាញយករបាយការណ៍ PDF សម្រាប់',
    'Open Map Location': 'បើកទីតាំងលើផែនទី',
    'Open Map': 'បើកផែនទី',
    'GPS Coordinates': 'កូអរដោនេ GPS',
    'Map link': 'តំណផែនទី',
    'Delivery info copied.': 'បានចម្លងព័ត៌មានដឹកជញ្ជូន។',
    'Could not copy delivery info.': 'មិនអាចចម្លងព័ត៌មានដឹកជញ្ជូនបានទេ។',
    'LOCATION / DELIVERY': 'ទីតាំង / ដឹកជញ្ជូន',
    'Fulfillment': 'វិធីទទួលទំនិញ',
    'Copy delivery info': 'ចម្លងព័ត៌មានដឹកជញ្ជូន',
    'Notes': 'កំណត់ចំណាំ',
    'TELEGRAM BOTS': 'បូត TELEGRAM',
    'Telegram Bots': 'បូត Telegram ទាំងពីរ',
    'Two dedicated Telegram bots provided by Super Admin for each Pro shop.': 'បូត Telegram ដាច់ដោយឡែកពីរដែលផ្ដល់ដោយអ្នកគ្រប់គ្រងកំពូលសម្រាប់ហាងកញ្ចប់ Pro នីមួយៗ។',
    'Upgrade to Pro to unlock both shop Telegram bots: one for daily sales reports and one for customer orders & receipts by phone number.': 'ដំឡើងទៅកញ្ចប់ Pro ដើម្បីបើកបូត Telegram ទាំងពីររបស់ហាង៖ មួយសម្រាប់របាយការណ៍លក់ប្រចាំថ្ងៃ និងមួយទៀតសម្រាប់អតិថិជនបញ្ជាទិញ និងទទួលវិក្កយបត្រតាមលេខទូរស័ព្ទ។',
    'Daily Sales Report Bot': 'បូតរបាយការណ៍លក់ប្រចាំថ្ងៃ',
    'Sends automatic daily sales reports to your shop every day.': 'ផ្ញើរបាយការណ៍លក់ប្រចាំថ្ងៃដោយស្វ័យប្រវត្តិទៅហាងរបស់អ្នកជារៀងរាល់ថ្ងៃ។',
    'Customer Order & Receipt Bot': 'បូតបញ្ជាទិញ និងវិក្កយបត្រអតិថិជន',
    'Interacts with customers for online orders and sends receipts by customer phone number.': 'ទាក់ទងជាមួយអតិថិជនសម្រាប់ការបញ្ជាទិញអនឡាញ និងផ្ញើវិក្កយបត្រតាមលេខទូរស័ព្ទអតិថិជន។',
    'Open Report Bot': 'បើកបូតរបាយការណ៍',
    'Open Customer Bot': 'បើកបូតអតិថិជន',
    'Customer bot settings are managed in the Customer Menu & Telegram Bot card below.': 'ការកំណត់បូតអតិថិជនត្រូវបានគ្រប់គ្រងនៅក្នុងប្រអប់ «ម៉ឺនុយអតិថិជន និង Telegram Bot» ខាងក្រោម។',
    'REPORT BOT': 'បូតរបាយការណ៍',
    'CUSTOMER BOT & JOIN ALERT': 'បូតអតិថិជន និងដំណឹងចូលរួម',
    'Alert': 'ដំណឹង',
    'No alert ID': 'គ្មាន Alert ID',
    'Telegram bots require the Pro plan. Upgrade this shop to Pro to enable both bots and customer join alerts.': 'បូត Telegram តម្រូវឲ្យមានកញ្ចប់ Pro។ សូមដំឡើងហាងនេះទៅកញ្ចប់ Pro ដើម្បីបើកបូតទាំងពីរ និងការជូនដំណឹងពេលអតិថិជនចូលរួម។',
    'Could not update customer bot.': 'មិនអាចធ្វើបច្ចុប្បន្នភាពបូតអតិថិជនបានទេ។',
    'Late': 'យឺត',
    'Order Sent': 'បានផ្ញើការបញ្ជាទិញ',
    'Waiting Confirmation': 'រង់ចាំការបញ្ជាក់',
    'Order status progress': 'វឌ្ឍនភាពស្ថានភាពការបញ្ជាទិញ',
    'Save Invoice': 'រក្សាទុកវិក្កយបត្រ',
    'Invoice image saved.': 'បានរក្សាទុករូបភាពវិក្កយបត្រ។',
    'Save this invoice image for your records.': 'សូមរក្សាទុករូបភាពវិក្កយបត្រនេះទុកជាភស្តុតាង។',
    'Order sent to the shop! Please wait while staff review and confirm it.': 'ការបញ្ជាទិញត្រូវបានផ្ញើទៅហាងរួចហើយ! សូមរង់ចាំបុគ្គលិកពិនិត្យ និងបញ្ជាក់។',
    'Your order has been confirmed and completed by the shop.': 'ការបញ្ជាទិញរបស់អ្នកត្រូវបានបញ្ជាក់ និងបញ្ចប់ដោយហាងរួចរាល់។',
    'No confirmation within 1 hour. Your order is marked as Late — please contact the shop.': 'មិនមានការបញ្ជាក់ក្នុងរយៈពេល 1 ម៉ោង។ ការបញ្ជាទិញរបស់អ្នកត្រូវបានសម្គាល់ថា «យឺត» — សូមទាក់ទងហាង។',
    'Date & Time': 'កាលបរិច្ឆេទ និងម៉ោង',
    'CUSTOMER BOT': 'បូតអតិថិជន',
    'No customer bot assigned yet.': 'មិនទាន់មានបូតអតិថិជនត្រូវបានកំណត់ទេ។',
    'Uses the customer menu & receipt bot (by phone number), not the admin report bot.': 'ប្រើបូតម៉ឺនុយ និងវិក្កយបត្រអតិថិជន (តាមលេខទូរស័ព្ទ) មិនមែនបូតរបាយការណ៍អ្នកគ្រប់គ្រងទេ។',
    'Webhook active — customers sync automatically via the customer bot.': 'Webhook កំពុងដំណើរការ — អតិថិជនត្រូវបានធ្វើសមកាលកម្មដោយស្វ័យប្រវត្តិតាមបូតអតិថិជន។',
    // Income & Spending (Financial Tracking & Profit Analysis)
    'Income & Spending': 'ចំណូល និងចំណាយ',
    'PRO FINANCIAL TRACKING': 'ការតាមដានហិរញ្ញវត្ថុ PRO',
    'Track business revenue, expenses, dual-currency totals, and profit trends in real time.': 'តាមដានចំណូលអាជីវកម្ម ចំណាយ សរុបរូបិយប័ណ្ណពីរ និងនិន្នាការប្រាក់ចំណេញភ្លាមៗ។',
    'Pro Feature – Contact Super Admin to Enable': 'មុខងារ Pro – សូមទាក់ទងអ្នកគ្រប់គ្រងកំពូលដើម្បីបើកដំណើរការ',
    'Pro Feature – Contact Super Admin to Enable.': 'មុខងារ Pro – សូមទាក់ទងអ្នកគ្រប់គ្រងកំពូលដើម្បីបើកដំណើរការ។',
    'The Income & Spending module tracks business revenue, expenses, dual-currency totals, profit trends, and printable financial reports. Ask your Super Admin to enable it for this shop.': 'ម៉ូឌុលចំណូល និងចំណាយ ជួយតាមដានចំណូលអាជីវកម្ម ចំណាយ សរុបរូបិយប័ណ្ណពីរ និន្នាការប្រាក់ចំណេញ និងរបាយការណ៍បោះពុម្ព។ សូមទាក់ទងអ្នកគ្រប់គ្រងកំពូលដើម្បីបើកសម្រាប់ហាងនេះ។',
    'View Pro Features': 'មើលមុខងារ Pro',
    'Income': 'ចំណូល',
    'Spending': 'ចំណាយ',
    'TOTAL INCOME': 'ចំណូលសរុប',
    'TOTAL SPENDING': 'ចំណាយសរុប',
    'NET PROFIT': 'ប្រាក់ចំណេញសុទ្ធ',
    'Total Income': 'ចំណូលសរុប',
    'Total Spending': 'ចំណាយសរុប',
    'Net Profit': 'ប្រាក់ចំណេញសុទ្ធ',
    'POS': 'POS',
    'Manual': 'បញ្ចូលដោយដៃ',
    'Entries': 'កំណត់ត្រា',
    'Positive Margin': 'ចំណេញវិជ្ជមាន',
    'Net Deficit': 'ខាតសុទ្ធ',
    'Income vs. Spending Trend': 'និន្នាការចំណូល និងចំណាយ',
    'Filtered date range': 'ចន្លោះកាលបរិច្ឆេទដែលបានជ្រើស',
    'No financial activity found for the selected filters.': 'មិនមានទិន្នន័យហិរញ្ញវត្ថុសម្រាប់តម្រងដែលបានជ្រើសទេ។',
    'Add Transaction': 'បន្ថែមប្រតិបត្តិការ',
    'Edit Transaction': 'កែប្រែប្រតិបត្តិការ',
    'Delete Transaction?': 'លុបប្រតិបត្តិការនេះ?',
    'Edit transaction': 'កែប្រែប្រតិបត្តិការ',
    'Delete transaction': 'លុបប្រតិបត្តិការ',
    'FINANCIAL ENTRY': 'កំណត់ត្រាហិរញ្ញវត្ថុ',
    'Title / Description': 'ចំណងជើង / បរិយាយ',
    'TITLE / DESCRIPTION': 'ចំណងជើង / បរិយាយ',
    'Transaction Date': 'កាលបរិច្ឆេទប្រតិបត្តិការ',
    'Currency': 'រូបិយប័ណ្ណ',
    'Exchange Rate': 'អត្រាប្តូរប្រាក់',
    'Equivalent': 'សមមូល',
    'USD Equiv.': 'សមមូល USD',
    'USD EQUIV.': 'សមមូល USD',
    'Search title, category, or notes...': 'ស្វែងរកតាមចំណងជើង ប្រភេទ ឬកំណត់ចំណាំ...',
    'All Categories': 'គ្រប់ប្រភេទទាំងអស់',
    'Include POS sales': 'បញ្ចូលការលក់ POS',
    'Rows': 'ជួរ',
    'Print Report': 'បោះពុម្ពរបាយការណ៍',
    'Share': 'ចែករំលែក',
    'Copied': 'បានចម្លង',
    'Summary report copied to clipboard.': 'បានចម្លងសង្ខេបរបាយការណ៍រួចរាល់។',
    'Could not copy report summary.': 'មិនអាចចម្លងសង្ខេបរបាយការណ៍បានទេ។',
    'Financial Summary Report': 'របាយការណ៍សង្ខេបហិរញ្ញវត្ថុ',
    'INCOME & SPENDING REPORT': 'របាយការណ៍ចំណូល និងចំណាយ',
    'POS Sales': 'ការលក់ POS',
    'Manual Income': 'ចំណូលបញ្ចូលដោយដៃ',
    'Transactions': 'ប្រតិបត្តិការ',
    'No financial transactions match your filters yet.': 'មិនទាន់មានប្រតិបត្តិការហិរញ្ញវត្ថុត្រូវនឹងតម្រងរបស់អ្នកទេ។',
    'Transaction added.': 'បានបន្ថែមប្រតិបត្តិការរួចរាល់។',
    'Transaction updated.': 'បានធ្វើបច្ចុប្បន្នភាពប្រតិបត្តិការរួចរាល់។',
    'Transaction deleted.': 'បានលុបប្រតិបត្តិការរួចរាល់។',
    'Could not save transaction.': 'មិនអាចរក្សាទុកប្រតិបត្តិការបានទេ។',
    'Could not delete transaction.': 'មិនអាចលុបប្រតិបត្តិការបានទេ។',
    'Unable to load financial transactions.': 'មិនអាចទាញយកទិន្នន័យចំណូលចំណាយបានទេ។',
    'Select or type category': 'ជ្រើស ឬវាយបញ្ចូលប្រភេទ',
    'Optional': 'មិនបង្ខំ',
    'Daily Sales': 'ការលក់ប្រចាំថ្ងៃ',
    'Online Orders': 'ការបញ្ជាទិញអនឡាញ',
    'Catering': 'សេវាកម្មម្ហូបអាហារ',
    'Delivery Settlement': 'ទូទាត់ដឹកជញ្ជូន',
    'Other Income': 'ចំណូលផ្សេងៗ',
    'Rent': 'ថ្លៃជួល',
    'Utilities': 'ទឹកភ្លើង និងអ៊ីនធឺណិត',
    'Ingredients & Supplies': 'គ្រឿងផ្សំ និងសម្ភារៈ',
    'Staff Salaries': 'ប្រាក់ខែបុគ្គលិក',
    'Equipment & Maintenance': 'ឧបករណ៍ និងការថែទាំ',
    'Marketing': 'ទីផ្សារ',
    'Packaging': 'ការវេចខ្ចប់',
    'Transport': 'ការដឹកជញ្ជូន',
    'Other Expense': 'ចំណាយផ្សេងៗ',
    'FINANCE': 'ហិរញ្ញវត្ថុ',
    'Finance Module (Pro)': 'ម៉ូឌុលហិរញ្ញវត្ថុ (Pro)',
    'Enable Income & Spending module (Financial Tracking & Profit Analysis)': 'បើកដំណើរការម៉ូឌុលចំណូល និងចំណាយ (តាមដានហិរញ្ញវត្ថុ និងវិភាគប្រាក់ចំណេញ)',
    'Finance module enabled for': 'បានបើកម៉ូឌុលហិរញ្ញវត្ថុសម្រាប់',
    'Finance module disabled for': 'បានបិទម៉ូឌុលហិរញ្ញវត្ថុសម្រាប់',
    'Could not update finance module setting.': 'មិនអាចធ្វើបច្ចុប្បន្នភាពការកំណត់ហិរញ្ញវត្ថុបានទេ។',
    'Finance': 'ហិរញ្ញវត្ថុ',
    'Retry': 'ព្យាយាមម្ដងទៀត',
    'Deleting...': 'កំពុងលុប...',
    'Remove': 'លុប',
    'All Dates': 'គ្រប់កាលបរិច្ឆេទ',
    'Generated': 'បង្កើតនៅ',
    'Date Range': 'ចន្លោះកាលបរិច្ឆេទ',
    'Filter': 'តម្រង',
    'Period': 'រយៈពេល',
    'Shop': 'ហាង',
    'CSV': 'CSV',
    'CATEGORY': 'ប្រភេទ',
    'TYPE': 'ប្រភេទ',
    'AMOUNT': 'ចំនួនទឹកប្រាក់',
    'NOTES': 'កំណត់ចំណាំ',
    'DATE': 'កាលបរិច្ឆេទ',
    'Date': 'កាលបរិច្ឆេទ',
    'Type': 'ប្រភេទ',
    'Amount': 'ចំនួនទឹកប្រាក់',
    'All': 'ទាំងអស់',
    'No transactions found.': 'រកមិនឃើញប្រតិបត្តិការទេ។',
    'e.g. Weekend catering payment': 'ឧ. ប្រាក់ចំណូលសេវាកម្មចុងសប្ដាហ៍',
    'e.g. Shop rent or coffee beans': 'ឧ. ថ្លៃជួលហាង ឬគ្រាប់កាហ្វេ',
    'Supplier, invoice number, payment method, or details': 'អ្នកផ្គត់ផ្គង់ លេខវិក្កយបត្រ វិធីទូទាត់ ឬព័ត៌មានលម្អិត',
    "TODAY'S SPENDING": 'ចំណាយថ្ងៃនេះ',
    '7-DAY SPENDING': 'ចំណាយ 7 ថ្ងៃ',
    '7-DAY NET PROFIT': 'ប្រាក់ចំណេញសុទ្ធ 7 ថ្ងៃ',
    'Sales vs. Spending (7 days)': 'ការលក់ និងចំណាយ (7 ថ្ងៃ)',
    'Spending by category': 'ចំណាយតាមប្រភេទ',
    'No spending recorded in the last 7 days.': 'មិនមានកំណត់ត្រាចំណាយក្នុងរយៈពេល 7 ថ្ងៃចុងក្រោយទេ។',
    'Click to view details': 'ចុចដើម្បីមើលព័ត៌មានលម្អិត',
    'Margin': 'អត្រាចំណេញ',
    'entries': 'កំណត់ត្រា',
    'Chart legend': 'សញ្ញាសម្គាល់ក្រាហ្វ',
    'Sales': 'ការលក់',
    'STAFF': 'បុគ្គលិក',
    'Staff & Attendance': 'បុគ្គលិក និងវត្តមាន',
    'STAFF & ATTENDANCE': 'បុគ្គលិក និងវត្តមាន',
    'TEAM & ATTENDANCE': 'ក្រុមការងារ និងវត្តមាន',
    'STAFF MANAGEMENT': 'គ្រប់គ្រងបុគ្គលិក',
    'STAFF ATTENDANCE': 'វត្តមានបុគ្គលិក',
    'STAFF ATTENDANCE QR': 'QR វត្តមានបុគ្គលិក',
    'Staff Management & QR Attendance (Pro)': 'គ្រប់គ្រងបុគ្គលិក និង QR វត្តមាន (Pro)',
    'Enable Staff Management & QR Attendance page (Pro only)': 'បើកការគ្រប់គ្រងបុគ្គលិក និងទំព័រស្កេន QR វត្តមាន (សម្រាប់ Pro ប៉ុណ្ណោះ)',
    'Enable Staff Management & no-login QR Attendance page (/attendance/{slug})': 'បើកការគ្រប់គ្រងបុគ្គលិក និងទំព័រស្កេន QR វត្តមានមិនបាច់ចូលគណនី (/attendance/{slug})',
    'Available on Pro plan only. Switch this shop to Pro to enable staff management and attendance QR scanning.': 'មានសម្រាប់តែគម្រោង Pro ប៉ុណ្ណោះ។ សូមប្ដូរហាងនេះទៅ Pro ដើម្បីបើកការគ្រប់គ្រងបុគ្គលិក និងការស្កេន QR វត្តមាន។',
    'Staff management enabled for': 'បានបើកការគ្រប់គ្រងបុគ្គលិកសម្រាប់',
    'Staff management disabled for': 'បានបិទការគ្រប់គ្រងបុគ្គលិកសម្រាប់',
    'Staff management and QR attendance are available for Pro shops only.': 'ការគ្រប់គ្រងបុគ្គលិក និង QR វត្តមាន មានសម្រាប់តែហាង Pro ប៉ុណ្ណោះ។',
    'Could not update staff management setting.': 'មិនអាចធ្វើបច្ចុប្បន្នភាពការកំណត់បុគ្គលិកបានទេ។',
    'Manage staff shifts, personal QR cards, and live check-in/out records.': 'គ្រប់គ្រងវេនការងារ កាត QR ផ្ទាល់ខ្លួន និងកំណត់ត្រាចូល-ចេញប្រចាំថ្ងៃ។',
    'Add Staff': 'បន្ថែមបុគ្គលិក',
    'Add Staff Member': 'បន្ថែមបុគ្គលិកថ្មី',
    'Edit Staff Member': 'កែប្រែព័ត៌មានបុគ្គលិក',
    'Remove Staff Member': 'លុបបុគ្គលិក',
    'Create Staff': 'បង្កើតបុគ្គលិក',
    'ACTIVE STAFF': 'បុគ្គលិកសកម្ម',
    'CHECKED IN TODAY': 'បានចូលធ្វើការថ្ងៃនេះ',
    'LATE TODAY': 'យឺតថ្ងៃនេះ',
    'CHECKED OUT TODAY': 'បានចេញថ្ងៃនេះ',
    'Public Attendance Scan Page (No Login)': 'ទំព័រស្កេនវត្តមានសាធារណៈ (មិនបាច់ចូលគណនី)',
    'Copy Link': 'ចម្លងតំណ',
    'Copied': 'បានចម្លង',
    'Kiosk QR': 'QR ទំព័រស្កេន',
    'Open Scan Page': 'បើកទំព័រស្កេន',
    'Staff Directory': 'បញ្ជីបុគ្គលិក',
    'Attendance Logs': 'កំណត់ត្រាវត្តមាន',
    'CODE': 'លេខកូដ',
    'SHIFT': 'វេនការងារ',
    'TODAY': 'ថ្ងៃនេះ',
    'TIME': 'ម៉ោង',
    'ACTION': 'សកម្មភាព',
    'METHOD': 'វិធីសាស្ត្រ',
    'Shift': 'វេនការងារ',
    'Shift Start': 'ម៉ោងចូល',
    'Shift End': 'ម៉ោងចេញ',
    'Late Grace (minutes)': 'រយៈពេលអនុគ្រោះយឺត (នាទី)',
    'Grace': 'អនុគ្រោះ',
    'Staff Code': 'លេខកូដបុគ្គលិក',
    'Position / Role': 'តួនាទី / មុខតំណែង',
    'Phone Number': 'លេខទូរស័ព្ទ',
    'Active staff member': 'បុគ្គលិកកំពុងធ្វើការ',
    'On Time': 'ទាន់ពេល',
    'Late': 'យឺត',
    'Early Leave': 'ចេញមុនម៉ោង',
    'Completed': 'បានបញ្ចប់',
    'Checked In': 'បានចូល',
    'Checked Out': 'បានចេញ',
    'Not In Yet': 'មិនទាន់ចូល',
    'Check In': 'ចូលធ្វើការ',
    'Check Out': 'ចេញពីធ្វើការ',
    'In': 'ចូល',
    'Out': 'ចេញ',
    'Auto': 'ស្វ័យប្រវត្តិ',
    'Manual Check In': 'កត់ត្រាចូលដោយដៃ',
    'Manual Check Out': 'កត់ត្រាចេញដោយដៃ',
    'Reset QR': 'បង្កើត QR ថ្មី',
    'Download PNG': 'ទាញយក PNG',
    'Scan QR Camera': 'ស្កេន QR តាមកាមេរ៉ា',
    'Upload QR Image': 'បញ្ចូលរូបភាព QR',
    'Upload your personal QR image': 'បញ្ចូលរូបភាព QR ផ្ទាល់ខ្លួនរបស់អ្នក',
    'Choose a saved screenshot or photo of your staff attendance QR code from your phone.': 'ជ្រើសរើសរូបភាព ឬ Screenshot នៃកូដ QR វត្តមានផ្ទាល់ខ្លួនពីទូរស័ព្ទរបស់អ្នក។',
    'Choose QR Image': 'ជ្រើសរើសរូបភាព QR',
    'Reading QR...': 'កំពុងអាន QR...',
    'Recording...': 'កំពុងកត់ត្រា...',
    'Camera Scan': 'ស្កេនកាមេរ៉ា',
    'QR Upload': 'បញ្ចូលរូបភាព QR',
    'Manual': 'ដោយដៃ',
    'Hold your personal staff QR card in front of the camera to check in or out automatically.': 'ដាក់កាត QR បុគ្គលិករបស់អ្នកនៅមុខកាមេរ៉ា ដើម្បីកត់ត្រាចូល ឬចេញដោយស្វ័យប្រវត្តិ។',
    'Your QR image is read directly on this device and never uploaded to the server.': 'រូបភាព QR ត្រូវបានអានផ្ទាល់នៅលើឧបករណ៍នេះ និងមិនត្រូវបានបង្ហោះទៅម៉ាស៊ីនមេទេ។',
    'Recent check-ins on this device': 'ការកត់ត្រាថ្មីៗនៅលើឧបករណ៍នេះ',
    'All Staff': 'បុគ្គលិកទាំងអស់',
    'All Actions': 'គ្រប់សកម្មភាព',
    'Attendance Unavailable': 'ទំព័រវត្តមានមិនអាចប្រើបាន',
    'Loading attendance scanner...': 'កំពុងផ្ទុកម៉ាស៊ីនស្កេនវត្តមាន...',
    'Check-in recorded successfully.': 'បានកត់ត្រាចូលធ្វើការដោយជោគជ័យ។',
    'Check-out recorded successfully.': 'បានកត់ត្រាចេញពីធ្វើការដោយជោគជ័យ។',
    'No staff members yet. Add your first staff member to generate a personal attendance QR code.': 'មិនទាន់មានបុគ្គលិកទេ។ សូមបន្ថែមបុគ្គលិកដំបូង ដើម្បីបង្កើតកូដ QR វត្តមានផ្ទាល់ខ្លួន។',
    'No attendance records found for the selected filters.': 'រកមិនឃើញកំណត់ត្រាវត្តមានសម្រាប់តម្រងដែលបានជ្រើសទេ។',
    'Save or print this personal QR code to scan or upload at the shop attendance page.': 'រក្សាទុក ឬបោះពុម្ពកូដ QR ផ្ទាល់ខ្លួននេះ ដើម្បីស្កេន ឬបញ្ចូលរូបភាពនៅទំព័រវត្តមានហាង។',
    'Scan to open staff attendance page': 'ស្កេនដើម្បីបើកទំព័រវត្តមានបុគ្គលិក',
    'Location Settings': 'ការកំណត់ទីតាំង',
    'Shop Attendance Location': 'ទីតាំងវត្តមានហាង',
    'Restrict staff QR check-in and check-out to devices physically within your allowed distance from the shop.': 'កំណត់ឱ្យបុគ្គលិកអាចស្កេនចូល ឬចេញបានតែពេលនៅក្នុងចម្ងាយដែលអនុញ្ញាតពីហាងប៉ុណ្ណោះ។',
    'Require GPS location when staff scan attendance': 'តម្រូវឱ្យបើកទីតាំង GPS ពេលបុគ្គលិកស្កេនវត្តមាន',
    'If enabled, staff must turn on location access and stand inside the allowed radius before scanning or uploading a QR code.': 'ប្រសិនបើបើក បុគ្គលិកត្រូវបើក GPS និងនៅក្នុងចម្ងាយដែលអនុញ្ញាតមុនពេលស្កេន ឬបញ្ចូលរូបភាព QR។',
    'Location Label': 'ឈ្មោះទីតាំង',
    'e.g. Main Counter – Phnom Penh': 'ឧទាហរណ៍៖ បញ្ជរធំ – ភ្នំពេញ',
    'Latitude': 'រយៈទទឹង (Latitude)',
    'Longitude': 'រយៈបណ្តោយ (Longitude)',
    'Use Current Location': 'ប្រើទីតាំងបច្ចុប្បន្ន',
    'Getting location...': 'កំពុងទាញយកទីតាំង...',
    'Current location captured': 'បានចាប់យកទីតាំងបច្ចុប្បន្ន',
    'Preview on Map': 'មើលលើផែនទី',
    'Allowed Distance (meters)': 'ចម្ងាយអនុញ្ញាត (ម៉ែត្រ)',
    'Quick distance presets': 'ជ្រើសរើសចម្ងាយរហ័ស',
    'Recommended: 50–150 meters for indoor cafes and shops to account for phone GPS accuracy. Exact shop coordinates are never shown on the public scan page.': 'ណែនាំ៖ ៥០–១៥០ ម៉ែត្រសម្រាប់ហាងកាហ្វេ និងហាងក្នុងអគារ ដើម្បីទប់ទល់ភាពលម្អៀង GPS ទូរស័ព្ទ។ កូអរដោនេពិតរបស់ហាងមិនត្រូវបានបង្ហាញលើទំព័រស្កេនសាធារណៈទេ។',
    'Save Location Settings': 'រក្សាទុកការកំណត់ទីតាំង',
    'Saving...': 'កំពុងរក្សាទុក...',
    'Attendance location settings saved.': 'បានរក្សាទុកការកំណត់ទីតាំងវត្តមាន។',
    'Could not save location settings.': 'មិនអាចរក្សាទុកការកំណត់ទីតាំងបានទេ។',
    'Geolocation is not supported on this browser.': 'កម្មវិធីរុករកនេះមិនគាំទ្រទីតាំង GPS ទេ។',
    'Location permission was denied. Please allow location access in your browser.': 'សិទ្ធិចូលប្រើទីតាំងត្រូវបានបដិសេធ។ សូមអនុញ្ញាតទីតាំងនៅក្នុងកម្មវិធីរុករករបស់អ្នក។',
    'Location request timed out. Try again outdoors or near a window.': 'សំណើទីតាំងផុតពេលកំណត់។ សូមសាកល្បងម្ដងទៀតនៅទីវាល ឬក្បែរបង្អួច។',
    'Could not read your current location. Check GPS settings and try again.': 'មិនអាចអានទីតាំងបច្ចុប្បន្នបានទេ។ សូមពិនិត្យការកំណត់ GPS ហើយសាកល្បងម្ដងទៀត។',
    'Enter both latitude and longitude.': 'សូមបញ្ចូលទាំងរយៈទទឹង និងរយៈបណ្តោយ។',
    'Set the shop location before requiring GPS attendance.': 'សូមកំណត់ទីតាំងហាងមុនពេលតម្រូវឱ្យប្រើ GPS។',
    'Latitude must be between -90 and 90.': 'រយៈទទឹងត្រូវតែនៅចន្លោះ -90 និង 90។',
    'Longitude must be between -180 and 180.': 'រយៈបណ្តោយត្រូវតែនៅចន្លោះ -180 និង 180។',
    'Allowed distance must be between 10 and 5000 meters.': 'ចម្ងាយអនុញ្ញាតត្រូវតែនៅចន្លោះ 10 និង 5000 ម៉ែត្រ។',
    'GPS Required': 'តម្រូវឱ្យបើក GPS',
    'GPS Not Set': 'មិនទាន់កំណត់ GPS',
    'Optional': 'មិនបង្ខំ',
    'DISTANCE': 'ចម្ងាយ',
    'Distance': 'ចម្ងាយ',
    'Allowed': 'អនុញ្ញាត',
    'Checking your current location...': 'កំពុងពិនិត្យទីតាំងបច្ចុប្បន្នរបស់អ្នក...',
    'Please allow GPS access when your browser asks.': 'សូមអនុញ្ញាត GPS នៅពេលកម្មវិធីរុករកសួរ។',
    'Location verified': 'បានផ្ទៀងផ្ទាត់ទីតាំង',
    'Within allowed range': 'ស្ថិតក្នុងចម្ងាយអនុញ្ញាត',
    'Location is too far': 'ទីតាំងនៅឆ្ងាយពេក',
    'Move closer to the shop and try again.': 'សូមចូលទៅជិតហាង ហើយសាកល្បងម្ដងទៀត។',
    'Current location required': 'តម្រូវឱ្យបើកទីតាំងបច្ចុប្បន្ន',
    'Please turn on your current location (GPS) to scan attendance.': 'សូមបើកទីតាំងបច្ចុប្បន្ន (GPS) ដើម្បីស្កេនវត្តមាន។',
    'Shop attendance location has not been set by admin yet.': 'អ្នកគ្រប់គ្រងមិនទាន់បានកំណត់ទីតាំងហាងនៅឡើយទេ។',
    'Ask your shop admin to configure the shop location and allowed distance in Staff Management.': 'សូមឱ្យអ្នកគ្រប់គ្រងហាងកំណត់ទីតាំងហាង និងចម្ងាយអនុញ្ញាតនៅក្នុងផ្នែកគ្រប់គ្រងបុគ្គលិក។',
    'Verifying that you are within the allowed shop distance before unlocking the scanner.': 'កំពុងផ្ទៀងផ្ទាត់ថាអ្នកស្ថិតនៅក្នុងចម្ងាយអនុញ្ញាតមុនពេលបើកម៉ាស៊ីនស្កេន។',
    'Scanning and QR upload are unlocked only when your device is at the shop with GPS enabled.': 'ការស្កេន និងបញ្ចូលរូបភាព QR អាចប្រើបានតែពេលឧបករណ៍របស់អ្នកនៅហាង និងបើក GPS ប៉ុណ្ណោះ។',
    'You are': 'អ្នកនៅចម្ងាយ',
    'from the shop': 'ពីហាង',
    'Allowed distance is': 'ចម្ងាយអនុញ្ញាតគឺ',
    'Enable / Retry Location': 'បើក / សាកល្បងទីតាំងម្ដងទៀត',
    'Checking...': 'កំពុងពិនិត្យ...',
    'Retry': 'សាកល្បងម្ដងទៀត',
    'Search staff name or ID...': 'ស្វែងរកឈ្មោះបុគ្គលិក ឬអត្តលេខ...',
    'This Week': 'សប្ដាហ៍នេះ',
    'Custom': 'ផ្ទាល់ខ្លួន',
    'Filters': 'តម្រង',
    'Staff': 'បុគ្គលិក',
    'Action': 'សកម្មភាព',
    'Method': 'វិធីសាស្ត្រ',
    'From': 'ចាប់ពីថ្ងៃ',
    'To': 'ដល់ថ្ងៃ',
    'Settings': 'ការកំណត់',
    'Back to Attendance': 'ត្រឡប់ទៅវត្តមាន',
    'Repeat scan': 'ស្កេនស្ទួន',
    'Export Attendance CSV': 'នាំចេញវត្តមានជា CSV',
    'No attendance records to export.': 'មិនមានកំណត់ត្រាវត្តមានសម្រាប់នាំចេញទេ។',
    'Attendance CSV exported.': 'បាននាំចេញឯកសារ CSV វត្តមាន។',
    'Date range presets': 'ជម្រើសចន្លោះកាលបរិច្ឆេទ',
    'Active filters': 'តម្រងកំពុងប្រើ',
    'CHECK IN': 'ម៉ោងចូល',
    'CHECK OUT': 'ម៉ោងចេញ',
    'TOTAL TIME': 'ម៉ោងធ្វើការសរុប',
    'METHOD / DISTANCE': 'វិធីសាស្ត្រ / ចម្ងាយ',
    'Working': 'កំពុងធ្វើការ',
    'scans': 'ដង',
    'All scans on': 'ការស្កេនទាំងអស់នៅថ្ងៃ',
    'Change Photo': 'ប្ដូររូបថត',
    'JPG, PNG, or WebP · Max 2 MB': 'JPG, PNG ឬ WebP · អតិបរមា 2 MB',
    'Use a JPG, PNG, or WebP image.': 'សូមប្រើរូបភាព JPG, PNG ឬ WebP។',
    'Photo must be 2 MB or smaller.': 'រូបថតត្រូវមានទំហំ 2 MB ឬតូចជាងនេះ។',
    'Could not upload staff profile photo.': 'មិនអាចបង្ហោះរូបថតបុគ្គលិកបានទេ។',
    'Could not remove staff profile photo.': 'មិនអាចលុបរូបថតបុគ្គលិកបានទេ។',
});

const t = (text, language) => language === 'km' ? km[text] || text : text;
function bilingualSearchTerms(value) {
    const query = String(value || '').trim();
    if (!query) return [];
    const normalizedQuery = query.toLocaleLowerCase().normalize('NFC');
    const terms = new Set([query]);
    const exactMatches = [];
    const partialMatches = [];

    for (const [english, khmer] of Object.entries(km)) {
        const normalizedEnglish = english.toLocaleLowerCase().normalize('NFC');
        const normalizedKhmer = String(khmer).normalize('NFC');
        if (normalizedEnglish === normalizedQuery || normalizedKhmer === query.normalize('NFC')) {
            exactMatches.push([english, khmer]);
        } else if (Array.from(query).length >= 2 && (normalizedEnglish.includes(normalizedQuery) || normalizedKhmer.includes(query.normalize('NFC')))) {
            partialMatches.push([english, khmer]);
        }
    }

    for (const [english, khmer] of [...exactMatches.slice(0, 10), ...partialMatches.slice(0, 10)]) {
        terms.add(english);
        terms.add(khmer);
    }

    return [...terms].filter(Boolean).slice(0, 21);
}
const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const KHR_PER_USD = 4000;
const formatMoney = (amount, currency, exchangeRate = 4000) => {
    const value = Number(amount || 0);
    const safeValue = Number.isFinite(value) ? value : 0;
    if (currency === 'KHR') {
        const rate = Number(exchangeRate);
        return `៛${Math.round(safeValue * (Number.isFinite(rate) && rate > 0 ? rate : KHR_PER_USD)).toLocaleString('en-US')}`;
    }
    return safeValue.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
};
const roundMoney = amount => Math.round((Number(amount) + Number.EPSILON) * 100) / 100;

function readStorage(key, fallback) {
    try {
        const value = window.localStorage.getItem(key);
        return value === null ? fallback : JSON.parse(value);
    } catch (error) {
        console.error(`Could not read ${key} from localStorage:`, error);
        return fallback;
    }
}

function saveStorage(key, value) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.error(`Could not save ${key} to localStorage:`, error);
        return false;
    }
}

function App() {
    const [language, setLanguage] = useState(() => readStorage(STORAGE.language, 'km') === 'en' ? 'en' : 'km');
    const [currency, setCurrency] = useState(() => readStorage(STORAGE.currency, 'USD') === 'KHR' ? 'KHR' : 'USD');
    const [theme, setTheme] = useState(() => readStorage(STORAGE.theme, 'dark') === 'light' ? 'light' : 'dark');
    const [users, setUsers] = useState([]);
    const [categoryRecords, setCategoryRecords] = useState([]);
    const [products, setProducts] = useState([]);
    const [orders, setOrders] = useState([]);
    const [shifts, setShifts] = useState([]);
    const [openShift, setOpenShift] = useState(null);
    const [settings, setSettings] = useState({ telegramBotUsername: '', taxRate: 10, exchangeRate: KHR_PER_USD });
    const [dashboard, setDashboard] = useState({
        todaySales: 0,
        todayOrderCount: 0,
        totalSales: 0,
        totalOrderCount: 0,
        newOnlineCount: 0,
        lastSevenDays: [],
        bestSellers: [],
        salesByCategory: []
    });
    const [productRevision, setProductRevision] = useState(0);
    const [userRevision, setUserRevision] = useState(0);
    const [orderRevision, setOrderRevision] = useState(0);
    const [currentUser, setCurrentUser] = useState(null);
    const [activeShop, setActiveShop] = useState(null);
    const bgScopeKey = getBackgroundScopeKey(currentUser, activeShop?.id || currentUser?.shopId || null);
    const [bgSettings, setBgSettings] = useState(() => readBackgroundSettings(getBackgroundScopeKey(null, null)));
    const [permissions, setPermissions] = useState([]);
    const [shopBlockedError, setShopBlockedError] = useState(null);
    const [upgradePrompt, setUpgradePrompt] = useState(null);
    const [appBranding, setAppBranding] = useState(() => readCachedAppBranding());
    const handleAppBrandingChange = next => {
        const normalized = normalizeAppBranding(next);
        setAppBranding(normalized);
        writeCachedAppBranding(normalized);
        applyAppBrandingToDocument(normalized);
    };
    useEffect(() => {
        applyAppBrandingToDocument(appBranding);
        let active = true;
        fetchAppBranding().then(remote => {
            if (active && remote) setAppBranding(remote);
        }).catch(() => {});
        return () => { active = false; };
    }, []);
    useEffect(() => {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        if (import.meta.env.PROD) {
            navigator.serviceWorker.register('/sw.js').catch(() => {});
        } else {
            navigator.serviceWorker.getRegistrations()
                .then(regs => Promise.all(regs.map(reg => reg.unregister())))
                .catch(() => {});
        }
    }, []);
    const [view, setView] = useState(() => viewFromPathname(window.location.pathname) || (currentUser?.role === 'super_admin' ? 'super-admin' : currentUser?.role === 'admin' ? 'dashboard' : 'pos'));
    const [expandedAdminGroup, setExpandedAdminGroup] = useState('sales');
    const [publicOrderMode] = useState(() => new URLSearchParams(window.location.search).get('order') === 'online');
    const [digitalMenuMode] = useState(() => new URLSearchParams(window.location.search).get('menu') === 'digital');
    const [menuHubRoute] = useState(() => parseMenuHubRoute());
    const [tenantMenuRoute] = useState(() => parseTenantMenuRoute());
    const [attendanceRoute] = useState(() => parseAttendanceKioskRoute());
    const [cart, setCart] = useState([]);
    const [notice, setNotice] = useState('');
    const [auth, setAuth] = useState({ email: '', password: '' });
    const [authMessage, setAuthMessage] = useState('');
    const [loginPending, setLoginPending] = useState(false);
    const [orderPending, setOrderPending] = useState(false);
    const orderPendingRef = useRef(false);
    const orderRequestRef = useRef(null);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('All');
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [sendCustomerBotInvoice, setSendCustomerBotInvoice] = useState(false);
    const [loyaltyCard, setLoyaltyCard] = useState(null);
    const [loyaltyRewardId, setLoyaltyRewardId] = useState(null);
    const [paymentMethod, setPaymentMethod] = useState('Cash');
    const [onlineConfirmation, setOnlineConfirmation] = useState(null);
    const [receipt, setReceipt] = useState(null);
    const [recordToPrint, setRecordToPrint] = useState(null);
    const [productDraft, setProductDraft] = useState(null);
    const [userDraft, setUserDraft] = useState(null);
    const [profileOpen, setProfileOpen] = useState(false);
    const [orderDraft, setOrderDraft] = useState(null);
    const [reportDate, setReportDate] = useState(() => cafeDate());
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [mobileBarsHidden, setMobileBarsHidden] = useState(false);
    const [sidebarExpanded, setSidebarExpanded] = useState(() => readStorage(STORAGE.sidebarExpanded, false) === true);
    const [onlineSoundEnabled, setOnlineSoundEnabled] = useState(() => readStorage(STORAGE.onlineSound, true) !== false);
    const [onlineOrderAlert, setOnlineOrderAlert] = useState(null);
    const lastOnlineCountRef = useRef(null);
    const lastOnlineOrderIdRef = useRef(null);
    const onlineSoundEnabledRef = useRef(onlineSoundEnabled);
    const mobileBarsHiddenRef = useRef(false);

    useEffect(() => {
        document.documentElement.lang = language;
        document.title = language === 'km' ? 'ហាងហ្គោដដេកាហ្វេ' : 'Goodday Cafe';
        saveStorage(STORAGE.language, language);
    }, [language]);
    useEffect(() => {
        if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'super_admin')) return;
        api.put('/preferences/language', { language }).catch(() => {});
    }, [language, currentUser?.id, currentUser?.role]);
    useEffect(() => {
        saveStorage(STORAGE.currency, currency);
    }, [currency]);
    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        saveStorage(STORAGE.theme, theme);
    }, [theme]);
    useEffect(() => {
        setBgSettings(readBackgroundSettings(bgScopeKey));
    }, [bgScopeKey]);
    useEffect(() => {
        applyBackgroundToDocument(bgSettings, theme);
    }, [bgSettings, theme]);
    useEffect(() => {
        saveStorage(STORAGE.sidebarExpanded, sidebarExpanded);
    }, [sidebarExpanded]);
    useEffect(() => {
        onlineSoundEnabledRef.current = onlineSoundEnabled;
        saveStorage(STORAGE.onlineSound, onlineSoundEnabled);
    }, [onlineSoundEnabled]);
    useEffect(() => {
        if (digitalMenuMode || menuHubRoute) return undefined;
        const unlockOnce = () => {
            unlockAudio();
        };
        window.addEventListener('pointerdown', unlockOnce, { passive: true });
        window.addEventListener('keydown', unlockOnce, { passive: true });
        window.addEventListener('touchstart', unlockOnce, { passive: true });
        return () => {
            window.removeEventListener('pointerdown', unlockOnce);
            window.removeEventListener('keydown', unlockOnce);
            window.removeEventListener('touchstart', unlockOnce);
        };
    }, [digitalMenuMode, menuHubRoute]);
    useEffect(() => {
        setUpgradeRequiredHandler(info => setUpgradePrompt(info));
        return () => setUpgradeRequiredHandler(null);
    }, []);
    useEffect(() => {
        const onPopState = () => {
            const nextView = viewFromPathname(window.location.pathname);
            if (nextView) setView(nextView);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);
    useEffect(() => {
        mobileBarsHiddenRef.current = mobileBarsHidden;
    }, [mobileBarsHidden]);
    useEffect(() => {
        setMobileBarsHidden(false);
        mobileBarsHiddenRef.current = false;
    }, [view, mobileMenuOpen]);
    useEffect(() => {
        if (digitalMenuMode || tenantMenuRoute || menuHubRoute || !currentUser || publicOrderMode) {
            setMobileBarsHidden(false);
            mobileBarsHiddenRef.current = false;
            return undefined;
        }
        const mediaQuery = window.matchMedia('(max-width: 680px)');
        let lastY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
        let direction = 0;
        let accumulated = 0;
        let ticking = false;

        const updateHidden = nextHidden => {
            if (mobileBarsHiddenRef.current === nextHidden) return;
            mobileBarsHiddenRef.current = nextHidden;
            setMobileBarsHidden(nextHidden);
        };

        const evaluate = () => {
            ticking = false;
            if (!mediaQuery.matches || mobileMenuOpen) {
                updateHidden(false);
                lastY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
                accumulated = 0;
                direction = 0;
                return;
            }
            const currentY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
            const delta = currentY - lastY;
            lastY = currentY;

            if (currentY <= 48) {
                accumulated = 0;
                direction = 0;
                updateHidden(false);
                return;
            }

            if (delta === 0) return;

            const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            if (delta > 0 && currentY >= maxScroll - 24) return;

            const nextDir = delta > 0 ? 1 : -1;
            if (nextDir !== direction) {
                direction = nextDir;
                accumulated = 0;
            }
            accumulated += Math.abs(delta);

            if (direction === 1 && accumulated >= 10 && currentY > 64) {
                updateHidden(true);
            } else if (direction === -1 && accumulated >= 6) {
                updateHidden(false);
            }
        };

        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(evaluate);
        };

        const onMediaChange = () => {
            if (!mediaQuery.matches) updateHidden(false);
        };

        window.addEventListener('scroll', onScroll, { passive: true });
        if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onMediaChange);
        else mediaQuery.addListener(onMediaChange);

        return () => {
            window.removeEventListener('scroll', onScroll);
            if (mediaQuery.removeEventListener) mediaQuery.removeEventListener('change', onMediaChange);
            else mediaQuery.removeListener(onMediaChange);
        };
    }, [digitalMenuMode, tenantMenuRoute, menuHubRoute, currentUser, publicOrderMode, mobileMenuOpen]);
    useEffect(() => {
        let active = true;
        const loadServerData = async () => {
            if (tenantMenuRoute || menuHubRoute) return;
            try {
                if (digitalMenuMode) {
                    const menu = await api.get('/menu');
                    if (active) {
                        setProducts(menu.products || []);
                        if (Array.isArray(menu.categories)) setCategoryRecords(menu.categories);
                        setSettings(menu.settings);
                    }
                    return;
                }

                if (getToken()) {
                    const me = await api.get('/me');
                    if (!active) return;
                    const user = me.user;
                    setCurrentUser(user);
                    setActiveShop(me.shop || null);
                    setPermissions(Array.isArray(me.permissions) ? me.permissions : []);
                    setShopBlockedError(null);

                    const pathView = viewFromPathname(window.location.pathname);
                    const isSuper = user.role === 'super_admin';
                    if (!isSuper) {
                        setActiveShopId(me.shop?.id ?? null);
                    }
                    const hasShopContext = Boolean(me.shop?.id || getActiveShopId());

                    if (isSuper && !hasShopContext) {
                        setView(pathView === 'super-admin-profile' ? 'super-admin-profile' : 'super-admin');
                        return;
                    }

                    const [data, menu] = await Promise.all([api.get('/bootstrap'), api.get('/pos/menu')]);
                    if (active) {
                        setProducts(menu.products);
                        setOpenShift(data.openShift);
                        setSettings(data.settings);
                        setDashboard(data.dashboard);
                        lastOnlineCountRef.current = Number(data.dashboard?.newOnlineCount || 0);
                        setCategoryRecords(data.categories);
                        if (pathView) {
                            setView(pathView);
                        } else {
                            setView(user.role === 'super_admin' ? 'super-admin' : user.role === 'admin' ? 'dashboard' : 'pos');
                        }
                    }
                }
            } catch (error) {
                if (error.status === 401) {
                    setToken(null);
                    setActiveShopId(null);
                }
                if (error.status === 403 && ['SHOP_SUSPENDED', 'SHOP_EXPIRED', 'SHOP_NOT_ASSIGNED'].includes(error.code)) {
                    if (active) setShopBlockedError({ code: error.code, message: error.message });
                } else if (active) {
                    setNotice(error.message);
                }
            }
        };
        loadServerData();
        const menuRefresh = digitalMenuMode ? window.setInterval(() => {
            api.get('/menu').then(menu => {
                if (!active) return;
                setProducts(menu.products || []);
                if (Array.isArray(menu.categories)) setCategoryRecords(menu.categories);
                setSettings(menu.settings);
            }).catch(() => {});
        }, 30000) : null;
        return () => {
            active = false;
            if (menuRefresh) window.clearInterval(menuRefresh);
        };
    }, [digitalMenuMode, tenantMenuRoute, menuHubRoute]);
    useEffect(() => {
        if (!currentUser) return undefined;
        const refreshServerData = async () => {
            try {
                const [data, menu] = await Promise.all([api.get('/bootstrap'), api.get('/pos/menu')]);
                syncMenuProducts(menu.products);
                setOpenShift(data.openShift);
                setSettings(data.settings);
                setDashboard(data.dashboard);
                const rawIncomingOnlineCount = Number(data.dashboard?.newOnlineCount || 0);
                const rawLatestOnlineOrders = Array.isArray(data.dashboard?.latestOnlineOrders)
                    ? data.dashboard.latestOnlineOrders
                    : null;
                const latestOnlineOrders = rawLatestOnlineOrders
                    ? rawLatestOnlineOrders.filter(order => !isLateOnlineOrder(order))
                    : null;
                const filteredOutCount = rawLatestOnlineOrders
                    ? rawLatestOnlineOrders.length - latestOnlineOrders.length
                    : 0;
                const incomingOnlineCount = rawLatestOnlineOrders && rawLatestOnlineOrders.length > 0 && latestOnlineOrders.length === 0
                    ? 0
                    : Math.max(0, rawIncomingOnlineCount - filteredOutCount);
                const newestOrderId = latestOnlineOrders?.[0]?.id ?? latestOnlineOrders?.[0]?.invoice ?? null;
                const hasNewByCount = lastOnlineCountRef.current !== null && incomingOnlineCount > lastOnlineCountRef.current;
                const hasNewById = lastOnlineOrderIdRef.current !== null && newestOrderId !== null && newestOrderId !== lastOnlineOrderIdRef.current;
                if (hasNewByCount || hasNewById) {
                    const added = Math.max(1, incomingOnlineCount - (lastOnlineCountRef.current ?? 0));
                    let alertOrders = latestOnlineOrders || [];
                    if (!latestOnlineOrders) {
                        try {
                            const fallback = await api.get('/orders?search=New');
                            alertOrders = (fallback?.data || [])
                                .filter(entry => entry.orderType === 'online' && entry.status === 'New' && !isLateOnlineOrder(entry))
                                .slice(0, 5);
                        } catch {
                            alertOrders = [];
                        }
                    }
                    if (alertOrders.length > 0) {
                        setOnlineOrderAlert({ count: incomingOnlineCount, added, orders: alertOrders, triggeredAt: Date.now() });
                        if (onlineSoundEnabledRef.current) {
                            playOnlineOrderAlertSound();
                        }
                    }
                }
                lastOnlineCountRef.current = incomingOnlineCount;
                if (newestOrderId !== null) lastOnlineOrderIdRef.current = newestOrderId;
                setCategoryRecords(data.categories);
                setProductRevision(previous => previous + 1);
                setUserRevision(previous => previous + 1);
                setOrderRevision(previous => previous + 1);
            } catch (error) {
                if (error.status === 401 || error.status === 403) {
                    setToken(null);
                    setCurrentUser(null);
                    setAuthMessage(error.message);
                } else {
                    setNotice(error.message);
                }
            }
        };
        const interval = window.setInterval(refreshServerData, 8000);
        return () => window.clearInterval(interval);
    }, [currentUser?.id]);
    useEffect(() => {
        if (!onlineOrderAlert || !onlineSoundEnabled) return undefined;
        const repeatTimer = window.setInterval(() => {
            if (onlineSoundEnabledRef.current) {
                playOnlineOrderAlertSound();
            }
        }, 8000);
        return () => window.clearInterval(repeatTimer);
    }, [onlineOrderAlert?.triggeredAt, onlineSoundEnabled]);
    useEffect(() => {
        if (!notice) return undefined;
        const timer = window.setTimeout(() => setNotice(''), 3500);
        return () => window.clearTimeout(timer);
    }, [notice]);
    const isSuperAdmin = currentUser?.role === 'super_admin';
    const isAdmin = currentUser?.role === 'admin' || (isSuperAdmin && Boolean(activeShop));
    const isCashier = currentUser?.role === 'cashier';
    const tUI = text => t(text, language);
    const money = amount => formatMoney(amount, currency, settings.exchangeRate);
    const categories = useMemo(
        () => categoryRecords.length
            ? categoryRecords.map(item => item.name)
            : [...new Set(products.map(product => product.category).filter(Boolean))].sort(),
        [categoryRecords, products]
    );
    const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = roundMoney(cart.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const selectedLoyaltyReward = useMemo(() => {
        const next = loyaltyCard?.nextReward;
        if (!loyaltyCard || loyaltyCard.isExpiredCard || !next) return null;
        const nextComplete = Boolean(next.isComplete ?? (loyaltyCard.cycleVisits >= next.requiredVisits && loyaltyCard.cycleSpend >= next.requiredSpend));
        return (loyaltyCard.availableRewards || []).find(
            reward => reward.id === Number(loyaltyRewardId) && !reward.isExpired && (nextComplete || reward.source === 'rule')
        ) || null;
    }, [loyaltyCard, loyaltyRewardId]);
    const loyaltyDiscount = selectedLoyaltyReward?.type === 'percent_discount'
        ? roundMoney(Math.min(subtotal, subtotal * Number(selectedLoyaltyReward.percent || 0) / 100))
        : 0;
    const taxableSubtotal = roundMoney(Math.max(0, subtotal - loyaltyDiscount));
    const taxRate = Number(settings.taxRate ?? 10);
    const tax = roundMoney(taxableSubtotal * taxRate / 100);
    const total = roundMoney(taxableSubtotal + tax);
    const filteredProducts = products.filter(product =>
        product.available &&
        (category === 'All' || product.category === category) &&
        (!search.trim() || bilingualSearchTerms(search).some(term => (product.name + ' ' + product.description + ' ' + product.category + ' ' + product.barcode + ' ' + tUI(product.name) + ' ' + tUI(product.category)).toLocaleLowerCase().includes(term.toLocaleLowerCase())))
    );
    const todayOrders = orders.filter(order => cafeDate(new Date(order.createdAt)) === cafeDate());
    const todaySales = dashboard.todaySales;
    const newOnlineCount = dashboard.newOnlineCount;
    const lowStockCount = Number(dashboard.lowStockCount || 0);
    const selectedReportOrders = orders.filter(order => cafeDate(new Date(order.createdAt)) === reportDate);
    const reportSales = roundMoney(selectedReportOrders.reduce((sum, order) => sum + Number(order.total || 0), 0));
    const adminCashiers = users.filter(user => user.role === 'cashier');

    const notify = message => setNotice(message);
    const changeLanguage = next => setLanguage(next === 'en' ? 'en' : 'km');
    const changeCurrency = next => setCurrency(next === 'KHR' ? 'KHR' : 'USD');
    const changeTheme = next => setTheme(next === 'dark' ? 'dark' : 'light');
    const changeBgSettings = next => setBgSettings(saveBackgroundSettings(bgScopeKey, next));
    const applyBgAsDefault = next => {
        const saved = saveDefaultBackgroundSettings(next, bgScopeKey);
        setBgSettings(saved);
        notify('Default background saved for this device.');
    };
    const resetBgSettings = () => {
        const next = clearBackgroundSettings(bgScopeKey);
        setBgSettings(next.id === bgSettings.id ? { id: 'default', dim: 28, blur: 0, glass: true } : next);
        if (next.id !== 'default') {
            saveBackgroundSettings(bgScopeKey, { id: 'default', dim: 28, blur: 0, glass: true });
            setBgSettings({ id: 'default', dim: 28, blur: 0, glass: true });
        }
        notify('Background reset to default.');
    };
    function syncMenuProducts(menuProducts) {
        setProducts(menuProducts);
        setCart(previous => previous.map(item => {
            const product = menuProducts.find(candidate => candidate.id === item.id);
            return product ? {
                ...item,
                price: Number(product.salePrice ?? product.price),
                originalPrice: Number(product.price),
                promotionName: product.promotion?.name ?? null,
                discountPercent: product.promotion?.discountPercent ?? null
            } : item;
        }));
    }
    async function refreshMenuPricing() {
        try {
            const menu = await api.get(digitalMenuMode ? '/menu' : '/pos/menu');
            syncMenuProducts(menu.products);
        } catch (error) {
            notify(error.message);
        }
    }
    function categoriesChanged() {
        setProductRevision(previous => previous + 1);
        refreshMenuPricing();
    }
    const shiftIsOpen = Boolean(openShift && !openShift.closedAt);
    const initials = name => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');
    const categoriesLabel = value => tUI(value);

    function setActiveView(next) {
        if (['dashboard', 'products', 'categories', 'users', 'reports', 'promotions', 'tax', 'shift-history'].includes(next) && !isAdmin) {
            notify('Only a manager can access that page.');
            return;
        }
        setView(next);
        setMobileMenuOpen(false);
    }

    function addToCart(product) {
        if (orderPendingRef.current) {
            notify('Please wait for the order to finish before changing the cart.');
            return;
        }
        if (!product.available) return;
        const salePrice = Number(product.salePrice ?? product.price);
        setCart(previous => {
            const existing = previous.find(item => item.id === product.id);
            return existing
                ? previous.map(item => item.id === product.id
                    ? {
                        ...item,
                        price: salePrice,
                        originalPrice: Number(product.price),
                        promotionName: product.promotion?.name ?? null,
                        discountPercent: product.promotion?.discountPercent ?? null,
                        quantity: item.quantity + 1
                    }
                    : item)
                : [...previous, {
                    id: product.id,
                    name: product.name,
                    image: product.image,
                    price: salePrice,
                    originalPrice: Number(product.price),
                    promotionName: product.promotion?.name ?? null,
                    discountPercent: product.promotion?.discountPercent ?? null,
                    quantity: 1
                }];
        });
    }

    function changeQuantity(item, amount) {
        if (orderPendingRef.current) return;
        setCart(previous => previous
            .map(line => line.id === item.id ? { ...line, quantity: line.quantity + amount } : line)
            .filter(line => line.quantity > 0));
    }

    function clearCart() {
        if (orderPendingRef.current) return;
        setCart([]);
    }

    function removeCartItem(item) {
        if (orderPendingRef.current) return;
        setCart(previous => previous.filter(line => line.id !== item.id));
    }

    async function login(event) {
        event.preventDefault();
        if (loginPending) return;
        setLoginPending(true);
        setAuthMessage('');
        setShopBlockedError(null);
        try {
            setActiveShopId(null);
            const result = await api.post('/login', { email: auth.email.trim().toLowerCase(), password: auth.password });
            setToken(result.token);
            const user = result.user;
            setCurrentUser(user);
            setActiveShop(result.shop || null);
            setActiveShopId(user.role === 'super_admin' ? null : (result.shop?.id ?? null));
            setPermissions(Array.isArray(result.permissions) ? result.permissions : []);

            if (user.role === 'super_admin') {
                setView('super-admin');
                window.history.pushState({}, '', '/super-admin');
                setAuthMessage('');
                return;
            }

            const [data, menu] = await Promise.all([api.get('/bootstrap'), api.get('/pos/menu')]);
            setProducts(menu.products);
            setOpenShift(data.openShift);
            setSettings(data.settings);
            setDashboard(data.dashboard);
            lastOnlineCountRef.current = Number(data.dashboard?.newOnlineCount || 0);
            lastOnlineOrderIdRef.current = data.dashboard?.latestOnlineOrders?.[0]?.id ?? data.dashboard?.latestOnlineOrders?.[0]?.invoice ?? null;
            stopOnlineOrderAlertSound();
            setOnlineOrderAlert(null);
            setCategoryRecords(data.categories);
            setView(user.role === 'admin' ? 'dashboard' : 'pos');
            setAuthMessage('');
        } catch (error) {
            setToken(null);
            setActiveShopId(null);
            setAuthMessage(error.status === 429
                ? 'Too many sign-in attempts. Please wait one minute before trying again.'
                : error.message);
        } finally {
            setLoginPending(false);
        }
    }

    async function handleEnterShop(shop) {
        if (!shop?.id) return;
        setActiveShopId(shop.id);
        setActiveShop(shop);
        setCart([]);
        setCustomerName('');
        setCustomerPhone('');
        setLoyaltyCard(null);
        setLoyaltyRewardId(null);
        orderRequestRef.current = null;
        try {
            const [data, menu] = await Promise.all([api.get('/bootstrap'), api.get('/pos/menu')]);
            setProducts(menu.products);
            setOpenShift(data.openShift);
            setSettings(data.settings);
            setDashboard(data.dashboard);
            setCategoryRecords(data.categories);
            setView('dashboard');
            notify(`Viewing ${shop.name} (support mode).`);
        } catch (error) {
            notify(error.message || 'Unable to enter shop context.');
        }
    }

    function handleExitShop() {
        setActiveShopId(null);
        setActiveShop(null);
        setCart([]);
        setOpenShift(null);
        setLoyaltyCard(null);
        setLoyaltyRewardId(null);
        orderRequestRef.current = null;
        setView('super-admin');
        window.history.pushState({}, '', '/super-admin');
    }

    function navigateView(nextView) {
        const mappedPath = pathnameForView(nextView);
        if (mappedPath && window.location.pathname !== mappedPath) {
            window.history.pushState({}, '', mappedPath);
        } else if (!mappedPath && window.location.pathname !== '/') {
            window.history.pushState({}, '', '/');
        }
        setActiveView(nextView);
    }

    function attachLoyaltyCard(card) {
        setLoyaltyCard(card || null);
        setLoyaltyRewardId(null);
        if (card?.name && !customerName.trim()) {
            setCustomerName(card.name);
        }
    }

    async function lookupLoyaltyCard(rawCode) {
        const found = await api.get(`/loyalty/cards/find?code=${encodeURIComponent(String(rawCode || '').trim())}`);
        if (found?.isExpiredCard || !found?.nextReward) {
            clearLoyaltyCard();
            throw new Error('This save points card is expired.');
        }
        attachLoyaltyCard(found);
        if (found?.hasExpiredPromotion || found?.expiredRewards?.length > 0) {
            notify(tUI('This promotion is expired.'));
        }
        return found;
    }

    function clearLoyaltyCard() {
        setLoyaltyCard(null);
        setLoyaltyRewardId(null);
    }

    async function logout() {
        try {
            await api.post('/logout');
        } catch (error) {
            setNotice(error.message);
        }
        setToken(null);
        setActiveShopId(null);
        setActiveShop(null);
        setPermissions([]);
        setShopBlockedError(null);
        setCurrentUser(null);
        setAuth({ email: '', password: '' });
        setCart([]);
        setLoyaltyCard(null);
        setLoyaltyRewardId(null);
        lastOnlineCountRef.current = null;
        lastOnlineOrderIdRef.current = null;
        stopOnlineOrderAlertSound();
        setOnlineOrderAlert(null);
        setView('pos');
        if (window.location.pathname !== '/') window.history.pushState({}, '', '/');
    }

    async function toggleShift() {
        try {
            if (shiftIsOpen) {
                let closed;
                try {
                    closed = await api.post('/shifts/close');
                } catch (error) {
                    if (error.status === 409 && error.data?.requiresConfirmation) {
                        const pending = Number(error.data?.unsettledOnlineCount || 0);
                        const promptMessage = pending > 0
                            ? `${error.message} (${pending})`
                            : error.message;
                        if (!window.confirm(promptMessage)) return;
                        closed = await api.post('/shifts/close', { force: true });
                    } else {
                        throw error;
                    }
                }
                if (closed.recorded) setShifts(previous => [closed, ...previous]);
                setOpenShift(null);
                notify(closed.recorded ? 'Shift closed.' : 'Empty shift closed. No history was saved.');
            } else {
                const opened = await api.post('/shifts/open');
                setOpenShift(opened);
                notify('Your shift is open. Have a lovely service!');
            }
        } catch (error) {
            notify(error.message);
        }
    }

    async function submitOrder(online = false) {
        if (orderPendingRef.current) return;
        if (!cart.length) return;
        if (!online && !shiftIsOpen) {
            notify('Open a shift before completing orders.');
            return;
        }
        const name = customerName.trim();
        if (online && !name) {
            notify('Please enter your name so the cafe knows who to prepare the order for.');
            return;
        }
        const requestFingerprint = JSON.stringify({
            shopId: activeShop?.id ?? null,
            online,
            name,
            phone: customerPhone.trim(),
            sendCustomerBotInvoice: !online && sendCustomerBotInvoice && Boolean(customerPhone.trim()),
            paymentMethod,
            loyaltyCardCode: !online && loyaltyCard ? loyaltyCard.code : null,
            loyaltyRewardId: !online && loyaltyCard && selectedLoyaltyReward ? selectedLoyaltyReward.id : null,
            items: cart.map(item => ({ id: item.id, quantity: item.quantity }))
        });
        if (orderRequestRef.current?.fingerprint !== requestFingerprint) {
            const createRequestId = window.crypto?.randomUUID?.bind(window.crypto);
            orderRequestRef.current = {
                fingerprint: requestFingerprint,
                id: createRequestId ? createRequestId() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
            };
        }
        orderPendingRef.current = true;
        setOrderPending(true);
        try {
            const payload = {
                orderType: online ? 'online' : 'counter',
                customerName: name,
                customerPhone: customerPhone.trim(),
                paymentMethod,
                items: cart.map(item => ({ id: item.id, quantity: item.quantity })),
                clientRequestId: orderRequestRef.current.id
            };
            if (!online && sendCustomerBotInvoice && customerPhone.trim()) {
                payload.sendCustomerBotInvoice = true;
            }
            if (!online && loyaltyCard) {
                payload.loyaltyCardCode = loyaltyCard.code;
                if (selectedLoyaltyReward) payload.loyaltyRewardId = selectedLoyaltyReward.id;
            }
            const order = await api.post('/orders', payload);
            orderRequestRef.current = null;
            setOrderRevision(previous => previous + 1);
            setCart([]);
            setCustomerName('');
            setCustomerPhone('');
            setSendCustomerBotInvoice(false);
            setLoyaltyCard(null);
            setLoyaltyRewardId(null);
            if (online) setOnlineConfirmation(order);
            else {
                setReceipt(order);
                if (order.customerBotInvoice?.sent) {
                    notify(order.customerBotInvoice.subscriberName
                        ? `${tUI('Invoice sent to Telegram bot')}: ${order.customerBotInvoice.subscriberName}`
                        : tUI('Invoice sent to Telegram bot.'));
                } else if (order.customerBotInvoice && !order.customerBotInvoice.sent) {
                    notify(tUI(order.customerBotInvoice.error || 'Could not send invoice to Telegram bot.'));
                }
                if (order.earnedLoyaltyRewards?.length) {
                    notify(`${tUI('Order completed. Customer earned reward')}: ${order.earnedLoyaltyRewards.map(reward => reward.title).join(', ')}`);
                }
                if (order.lowStockAlerts?.length) {
                    notify(`⚠️ ${tUI('Low stock alert')}: ${order.lowStockAlerts.map(item => `${item.name} (${item.quantity} ${item.unit})`).join(', ')}`);
                }
                api.get('/bootstrap').then(data => setDashboard(data.dashboard)).catch(error => notify(error.message));
            }
        } catch (error) {
            notify(error.message);
        } finally {
            orderPendingRef.current = false;
            setOrderPending(false);
        }
    }

    async function saveProduct(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const imageFile = form.get('image');
        const imageUrl = String(form.get('imageUrl') || '').trim();
        const draft = {
            name: String(form.get('name') || '').trim(),
            category: String(form.get('category') || '').trim(),
            description: String(form.get('description') || '').trim(),
            price: Number(form.get('price')),
            barcode: String(form.get('barcode') || '').trim(),
            available: form.get('available') === 'on'
        };
        if (!draft.name || !draft.category || !Number.isFinite(draft.price) || draft.price <= 0) {
            notify('Add a name, category, and price greater than zero.');
            return;
        }
        if (!productDraft.id && !(imageFile instanceof File && imageFile.name) && !imageUrl) {
            notify(tUI('Add a product image URL or upload an image.'));
            return;
        }

        const payload = new FormData();
        Object.entries(draft).forEach(([key, value]) => payload.append(key, String(value)));
        payload.set('available', draft.available ? '1' : '0');
        if (imageFile instanceof File && imageFile.name) payload.append('image', imageFile);
        if (imageUrl) payload.append('imageUrl', imageUrl);
        if (productDraft.id) payload.append('_method', 'PUT');

        try {
            const saved = productDraft.id
                ? await api.postForm(`/products/${encodeURIComponent(productDraft.id)}`, payload)
                : await api.postForm('/products', payload);
            setProducts(previous => {
                const remaining = previous.filter(product => product.id !== saved.id);
                return saved.available ? [...remaining, saved] : remaining;
            });
            setProductRevision(previous => previous + 1);
            setProductDraft(null);
            notify(productDraft.id ? 'Product details saved.' : 'Your new product is on the menu.');
        } catch (error) {
            notify(error.message);
        }
    }

    async function saveUser(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const draft = {
            name: String(form.get('name') || '').trim(),
            email: String(form.get('email') || '').trim().toLowerCase(),
            password: String(form.get('password') || ''),
            active: userDraft.id ? form.has('active') : true
        };
        const existing = Boolean(userDraft.id);
        if (!draft.name || !draft.email.includes('@')) {
            notify('Enter the cashier name and a valid email address.');
            return;
        }
        if ((!existing && draft.password.length < 6) || (draft.password && draft.password.length < 6)) {
            notify('Cashier passwords must contain at least 6 characters.');
            return;
        }
        try {
            if (existing) await api.put(`/cashiers/${userDraft.id}`, draft);
            else await api.post('/cashiers', draft);
            setUserRevision(previous => previous + 1);
            setUserDraft(null);
            notify(existing ? 'Cashier account updated.' : 'Cashier account created. They can now sign in.');
        } catch (error) {
            notify(error.message);
        }
    }

    function cleanTelegramBotUsername(value) {
        return String(value || '')
            .trim()
            .replace(/^@/, '')
            .replace(/^https?:\/\/t\.me\//i, '')
            .replace(/[/?#].*$/, '');
    }

    function buildTelegramOrderText(order) {
        if (!order?.items?.length) return '';
        return [
            order.orderType === 'online' ? 'New online order for Goodday Cafe.' : 'Order details from Goodday Cafe.',
            order.customerName ? `Name: ${order.customerName}` : '',
            order.customerPhone ? `Contact: ${order.customerPhone}` : '',
            order.invoice ? `Invoice: ${order.invoice}` : '',
            '',
            ...order.items.map(item => `${item.quantity} × ${item.name} — ${money(item.price * item.quantity)}`),
            '',
            `Total: ${money(order.total)}`
        ].filter(Boolean).join('\n');
    }

    function getTelegramBotUrl(order) {
        const username = cleanTelegramBotUsername(settings.telegramBotUsername);
        if (!username) return '';
        const base = `https://t.me/${username}`;
        const safeInvoice = String(order?.invoice || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 58);
        return safeInvoice ? `${base}?start=order_${safeInvoice}` : base;
    }

    function shareOrder(order) {
        if (!order?.items?.length) return;
        const botUrl = getTelegramBotUrl(order);
        if (!botUrl) {
            notify('Telegram bot username is not configured yet.');
            return;
        }
        window.location.assign(botUrl);
    }

    async function updateTelegramName(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const username = String(form.get('username') || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '').replace(/\/$/, '');
        if (username && !/^[a-zA-Z0-9_]{5,32}$/.test(username)) {
            notify('Telegram usernames use 5–32 letters, numbers, or underscores.');
            return;
        }
        try {
            const nextSettings = await api.put('/settings', { telegramBotUsername: username });
            setSettings(nextSettings);
            notify('Telegram bot username saved.');
        } catch (error) {
            notify(error.message);
        }
    }

    async function updateTaxRate(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const taxRate = Number(form.get('taxRate'));
        if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
            notify('Enter a tax rate between 0 and 100.');
            return;
        }
        try {
            const nextSettings = await api.put('/settings', { taxRate });
            setSettings(nextSettings);
            notify('Tax rate saved.');
        } catch (error) {
            notify(error.message);
        }
    }

    async function updateExchangeRate(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const exchangeRate = Number(form.get('exchangeRate'));
        if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 1000000) {
            notify('Enter an exchange rate greater than 0 and no more than 1,000,000 KHR per USD.');
            return;
        }
        try {
            const nextSettings = await api.put('/settings', { exchangeRate });
            setSettings(nextSettings);
            notify('Exchange rate saved.');
        } catch (error) {
            notify(error.message);
        }
    }

    async function toggleProductAvailability(product) {
        try {
            const payload = {
                name: product.name,
                category: product.category,
                description: product.description ?? '',
                price: product.price,
                available: !product.available
            };
            if (product.barcode) payload.barcode = product.barcode;
            const updated = await api.put(`/products/${encodeURIComponent(product.id)}`, payload);
            setProducts(previous => {
                const remaining = previous.filter(item => item.id !== updated.id);
                return updated.available ? [...remaining, updated] : remaining;
            });
            setProductRevision(previous => previous + 1);
        } catch (error) {
            notify(error.message);
        }
    }

    async function toggleUserActive(user) {
        try {
            await api.put(`/cashiers/${user.id}`, { ...user, active: user.active === false });
            setUserRevision(previous => previous + 1);
        } catch (error) {
            notify(error.message);
        }
    }

    async function deleteProduct(product) {
        if (!window.confirm(`Remove ${product.name} from the menu? Past orders will stay in your history.`)) return;
        try {
            await api.delete(`/products/${encodeURIComponent(product.id)}`);
            setProducts(previous => previous.filter(item => item.id !== product.id));
            setCart(previous => previous.filter(item => item.id !== product.id));
            setProductRevision(previous => previous + 1);
        } catch (error) {
            notify(error.message);
        }
    }

    async function deleteUser(user) {
        if (!window.confirm(`Permanently remove ${user.name}'s cashier account? Past orders will remain in reports.`)) return;
        try {
            await api.delete(`/cashiers/${user.id}`);
            setUserRevision(previous => previous + 1);
        } catch (error) {
            notify(error.message);
        }
    }

    async function changeOrderStatus(order) {
        try {
            const updated = await api.patch(`/orders/${encodeURIComponent(order.id)}/complete`);
            setOrders(previous => previous.map(item => item.id === updated.id ? updated : item));
            setOrderRevision(previous => previous + 1);
        } catch (error) {
            notify(error.message);
        }
    }

    async function deleteOrder(order) {
        if (!window.confirm(`${tUI('Delete order')} ${order.invoice}? ${tUI('This action cannot be undone.')}`)) return;
        try {
            await api.delete(`/orders/${encodeURIComponent(order.id)}`);
            setOrderRevision(previous => previous + 1);
            notify(tUI('Order deleted.'));
        } catch (error) {
            notify(error.message);
        }
    }

    function orderSaved() {
        setOrderDraft(null);
        setOrderRevision(previous => previous + 1);
    }

    function renderCart(customer = false) {
        return <>
            <div className="order-panel-head"><div><span className="eyebrow">{tUI('YOUR ORDER')}</span><h2>{customer ? 'A lovely choice' : 'Today, made yours'}</h2></div><span className="item-count">{cartCount} {tUI('items')}</span></div>
            {customer
                ? <><label className="field-label">{tUI('Your name')}<input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Name for the order')} required /></label><label className="field-label">{tUI('Phone or contact')}<input className="text-field" value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} placeholder={tUI('How can we reach you?')} /></label></>
                : <label className="customer-field"><span>{tUI('Customer name')} <small>{tUI('OPTIONAL')}</small></span><input className="text-field" value={customerName} onChange={event => setCustomerName(event.target.value)} placeholder={tUI('Walk-in customer')} /></label>}
            {cart.length ? <div className="cart-items">{cart.map(item => <div className="cart-item" key={item.id}>
                <img src={item.image} alt="" />
                <div className="cart-item-copy"><strong>{tUI(item.name)}</strong><span>{money(item.price)}</span></div>
                <div className="quantity-control"><button aria-label={tUI('Remove one')} onClick={() => changeQuantity(item, -1)}>−</button><span>{item.quantity}</span><button aria-label={tUI('Add one')} onClick={() => changeQuantity(item, 1)}>+</button></div>
            </div>)}</div> : <div className="cart-empty"><span className="empty-cup">◡</span><strong>{tUI('Choose something from the menu')}</strong><p>{tUI('Your order will show up here.')}</p></div>}
            {customer ? <div className="summary-total"><strong>{tUI('Total')} ({taxRate}%)</strong><strong>{money(total)}</strong></div> : <>
                <div className="order-summary"><div className="summary-row"><span>{tUI('Subtotal')}</span><span>{money(subtotal)}</span></div><div className="summary-row"><span>{tUI('Tax')} <small>({taxRate}%)</small></span><span>{money(tax)}</span></div><div className="summary-total"><strong>{tUI('Total')}</strong><strong>{money(total)}</strong></div></div>
                <label className="payment-select"><span>{tUI('Payment method')}</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option value="Cash">{tUI('Cash')}</option><option value="Card">{tUI('Card')}</option><option value="QR payment">{tUI('QR payment')}</option></select></label>
            </>}
            <button className="button button-primary button-wide checkout-button" onClick={() => submitOrder(customer)} disabled={!cart.length}>{tUI(customer ? 'Place online order' : 'Complete order')} <span>{money(total)} →</span></button>
            {customer && <p className="checkout-hint">{tUI('Pay at the cafe when you pick up your order.')}</p>}
            {!customer && !shiftIsOpen && <p className="checkout-hint">{tUI('Open a shift before completing orders.')}</p>}
        </>;
    }

    function renderPos() {
        return <section>
            <div className="page-heading pos-heading"><div><span className="eyebrow">{tUI('YOUR COUNTER, YOUR WAY')}</span><h1>{tUI("Make someone's day.")}</h1><p>{tUI('Choose a little something lovely from the menu.')}</p></div><div className="date-chip"><span className="date-chip-icon">☀</span><span><strong>{language === 'km' ? khmerWeekdays[new Date().getDay()] : new Date().toLocaleDateString('en-US', { weekday: 'long' })}</strong><br />{new Date().toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span></div></div>
            <div className="pos-layout"><div className="menu-panel">
                <div className="menu-tools"><div className="search-wrap"><span className="search-icon">⌕</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Find your favorite...')} aria-label={tUI('Search products')} /></div>
                    <div className="category-list"><button className={`category-chip${category === 'All' ? ' selected' : ''}`} onClick={() => setCategory('All')}>{tUI('Everything')} <span>{products.length}</span></button>{categories.map(item => <button key={item} className={`category-chip${category === item ? ' selected' : ''}`} onClick={() => setCategory(item)}>{categoriesLabel(item)}</button>)}</div>
                </div>
                <div className="product-grid">{filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} />)}
                    {!filteredProducts.length && <div className="empty-state"><span>☕</span><h3>{tUI('Nothing brewing here')}</h3><p>{tUI('Try a different search or category.')}</p></div>}
                </div>
            </div><aside className="order-panel">{renderCart()}</aside></div>
        </section>;
    }

    function renderDashboard() {
        const lastSeven = Array.from({ length: 7 }, (_, index) => {
            const day = new Date();
            day.setDate(day.getDate() - (6 - index));
            const dayOrders = orders.filter(order => new Date(order.createdAt).toDateString() === day.toDateString());
            return { key: day.toISOString(), label: language === 'km' ? khmerShortWeekdays[day.getDay()] : day.toLocaleDateString('en-US', { weekday: 'short' }), sales: dayOrders.reduce((sum, order) => sum + Number(order.total || 0), 0) };
        });
        const peak = Math.max(...lastSeven.map(day => day.sales), 1);
        const topProducts = new Map();
        orders.forEach(order => (order.items || []).forEach(item => {
            const current = topProducts.get(item.id) || { ...item, quantity: 0 };
            current.quantity += Number(item.quantity || 0);
            topProducts.set(item.id, current);
        }));
        const bestSellers = [...topProducts.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
        return <section>
            <div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('YOUR CAFE AT A GLANCE')}</span><h1>{language === 'km' ? `អរុណសួស្តី, ${currentUser.name}.` : `Good morning, ${currentUser.name}.`}</h1><p>{tUI('Here is how the cafe is doing today.')}</p></div><div className="dashboard-actions"><button className="button button-outline" onClick={() => setActiveView('pos')}>{tUI('Open point of sale')}</button><a className="button button-primary" href={`${window.location.pathname}?order=online`} target="_blank" rel="noreferrer">{tUI('Preview online menu')} ↗</a></div></div>
            <div className="metric-grid">
                <article className="metric-card"><span className="metric-icon metric-peach">＄</span><span className="metric-label">{tUI("TODAY'S SALES")}</span><strong>{money(todaySales)}</strong><small>{todayOrders.length} {tUI('orders')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-green">▤</span><span className="metric-label">{tUI('ORDERS TODAY')}</span><strong>{todayOrders.length}</strong><small>{tUI('Online and counter orders')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-blue">◷</span><span className="metric-label">{tUI('AVERAGE ORDER')}</span><strong>{money(todayOrders.length ? todaySales / todayOrders.length : 0)}</strong><small>{tUI('Average ticket today')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-lilac">↗</span><span className="metric-label">{tUI('NEW ONLINE ORDERS')}</span><strong>{newOnlineCount}</strong><small>{tUI('Enable sound in the sidebar for alerts')}</small></article>
            </div>
            <div className="dashboard-chart-grid">
                <article className="chart-card sales-chart-card"><div className="card-heading"><div><h2>{tUI('Sales over the last 7 days')}</h2><p>{tUI('Daily totals including tax')}</p></div><span className="chart-period">{tUI('LAST 7 DAYS')}</span></div><div className="sales-bar-chart">{lastSeven.map(day => <div className="sales-chart-column" key={day.key}><span className="sales-chart-value">{money(day.sales)}</span><div className="sales-bar-track"><div className="sales-bar" style={{ height: `${Math.max(4, day.sales / peak * 100)}%` }} /></div><span className="sales-chart-label">{day.label}</span></div>)}</div></article>
                <article className="chart-card"><div className="card-heading"><div><h2>{tUI('Best sellers')}</h2><p>{tUI('By units sold this week')}</p></div></div><div className="ranking-list">{bestSellers.map((item, index) => <div className="ranking-row" key={item.id}><span className="ranking-number">{index + 1}</span><img src={item.image} alt="" /><span className="ranking-copy"><strong>{item.name}</strong><small>{item.quantity} {tUI('sold')}</small></span><strong className="ranking-value">{money(item.price * item.quantity)}</strong></div>)}{!bestSellers.length && <p className="empty-popular">{tUI('Product sales appear after the first order.')}</p>}</div></article>
            </div>
        </section>;
    }

    function renderProducts() {
        return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('THE GOOD STUFF')}</span><h1>{tUI('Your menu, your magic.')}</h1><p>{tUI('Add, edit, or pause a product whenever you need.')}</p></div><button className="button button-primary" disabled={!categories.length} onClick={() => setProductDraft({ name: '', category: categories[0] || '', description: '', price: '', image: '', available: true })}>＋ {tUI('Add product')}</button></div>
            <div className="admin-toolbar"><div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Search products...')} /></div><span className="result-count">{products.length}</span></div>
            <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('PRODUCT')}</th><th>{tUI('CATEGORY')}</th><th>{tUI('PRICE')}</th><th>{tUI('AVAILABILITY')}</th><th /></tr></thead><tbody>
                {products.filter(product => `${product.name} ${product.category}`.toLowerCase().includes(search.toLowerCase())).map(product => <tr key={product.id}><td><div className="table-product"><img src={product.image} alt="" /><span><strong>{tUI(product.name)}</strong><small>{tUI(product.description)}</small></span></div></td><td><span className="soft-tag">{categoriesLabel(product.category)}</span></td><td className="table-price">{money(product.price)}</td><td><button className={`availability-toggle${product.available ? ' is-available' : ''}`} onClick={() => setProducts(previous => previous.map(item => item.id === product.id ? { ...item, available: !item.available } : item))}>{tUI(product.available ? 'Available' : 'Sold out')}</button></td><td><div className="row-actions"><button className="icon-button" aria-label={`Edit ${product.name}`} onClick={() => setProductDraft(product)}>✎</button><button className="icon-button danger-icon" aria-label={`Delete ${product.name}`} onClick={() => deleteProduct(product)}>×</button></div></td></tr>)}
            </tbody></table></div>{!products.length && <div className="empty-table">{tUI('Your menu is waiting. Add the first product to get started.')}</div>}</div>
        </section>;
    }

    function renderUsers() {
        return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('YOUR TEAM')}</span><h1>{tUI('People make the place.')}</h1><p>{tUI('Create cashier accounts and manage who can sign in.')}</p></div><button className="button button-primary" onClick={() => setUserDraft({ name: '', email: '', active: true })}>＋ {tUI('Add cashier')}</button></div>
            <div className="admin-toolbar"><div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Find a cashier...')} /></div><span className="result-count">{adminCashiers.length} {tUI('cashier accounts')}</span></div>
            <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('TEAM MEMBER')}</th><th>{tUI('EMAIL / LOGIN')}</th><th>{tUI('STATUS')}</th><th /></tr></thead><tbody>
                {adminCashiers.filter(user => `${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase())).map(user => <tr key={user.id}><td><div className="table-product"><span className="avatar">{initials(user.name)}</span><span><strong>{user.name}</strong><small>{tUI('Cashier')}</small></span></div></td><td>{user.email}</td><td><button className={`availability-toggle${user.active !== false ? ' is-available' : ''}`} onClick={() => setUsers(previous => previous.map(item => item.id === user.id ? { ...item, active: item.active === false } : item))}>{tUI(user.active === false ? 'Disabled' : 'Active')}</button></td><td><div className="row-actions"><button className="icon-button" aria-label={`Edit ${user.name}`} onClick={() => setUserDraft({ ...user, password: '' })}>✎</button><button className="icon-button danger-icon" aria-label={`Delete ${user.name}`} onClick={() => deleteUser(user)}>×</button></div></td></tr>)}
            </tbody></table></div>{!adminCashiers.length && <div className="empty-table">{tUI('No cashier accounts yet. Add one to let a team member sign in.')}</div>}</div>
        </section>;
    }

    function renderReports() {
        return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('A LITTLE PERSPECTIVE')}</span><h1>{tUI("How's business?")}</h1><p>{tUI('Your sales, made easy to understand.')}</p></div><label className="date-filter">{tUI('REPORT DATE')}<input type="date" value={reportDate} onChange={event => setReportDate(event.target.value)} /></label></div>
            <div className="metric-grid">
                <article className="metric-card"><span className="metric-icon metric-peach">＄</span><span className="metric-label">{tUI('GROSS SALES')}</span><strong>{money(reportSales)}</strong><small>{tUI('Completed orders for this day')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-green">▤</span><span className="metric-label">{tUI('ORDERS')}</span><strong>{selectedReportOrders.length}</strong><small>{tUI('Recent orders')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-blue">◷</span><span className="metric-label">{tUI('CASH SALES')}</span><strong>{money(selectedReportOrders.filter(order => order.paymentMethod === 'Cash').reduce((sum, order) => sum + order.total, 0))}</strong><small>{tUI('Cash')}</small></article>
                <article className="metric-card"><span className="metric-icon metric-lilac">▧</span><span className="metric-label">{tUI('CARD & QR')}</span><strong>{money(selectedReportOrders.filter(order => ['Card', 'QR payment'].includes(order.paymentMethod)).reduce((sum, order) => sum + order.total, 0))}</strong><small>{tUI('Card & QR')}</small></article>
            </div>
            <div className="report-columns"><div className="table-card report-table-card"><div className="card-heading"><div><h2>{tUI('Recent orders')}</h2><p>{reportDate}</p></div><button className="text-button" onClick={() => setActiveView('orders')}>{tUI('All orders')} →</button></div><div className="table-scroll"><table className="data-table"><thead><tr><th>{tUI('INVOICE')}</th><th>{tUI('TIME')}</th><th>{tUI('CUSTOMER')}</th><th>{tUI('TOTAL')}</th></tr></thead><tbody>{selectedReportOrders.slice(0, 7).map(order => <tr key={order.id}><td className="invoice-number">{order.invoice}</td><td>{new Date(order.createdAt).toLocaleTimeString()}</td><td>{order.customerName || tUI('Walk-in')}</td><td className="table-price">{money(order.total)}</td></tr>)}</tbody></table></div></div></div>
        </section>;
    }

    function renderOrders() {
        const matchingOrders = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).filter(order => `${order.invoice} ${order.customerName} ${order.status}`.toLowerCase().includes(search.toLowerCase()));
        return <section><div className="page-heading page-heading-row"><div><span className="eyebrow">{tUI('EVERY LITTLE MOMENT')}</span><h1>{tUI('Order history.')}</h1><p>{tUI('All the good things that have gone out the door.')}</p></div><div className="search-wrap admin-search"><span className="search-icon">⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={tUI('Invoice or customer...')} /></div></div>
            <div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr>{['INVOICE', 'DATE & TIME', 'CUSTOMER', 'ITEMS', 'CHANNEL', 'STATUS', 'PAYMENT', 'TOTAL', ''].map(head => <th key={head}>{tUI(head)}</th>)}</tr></thead><tbody>
                {matchingOrders.map(order => <tr key={order.id}><td className="invoice-number">{order.invoice}</td><td>{new Date(order.createdAt).toLocaleString()}</td><td>{order.customerName || tUI('Walk-in')}</td><td>{order.items.length} {tUI('items')}</td><td><span className="soft-tag">{tUI(order.orderType === 'online' ? 'Online' : 'Counter')}</span></td><td><span className="soft-tag">{tUI(order.status || 'Complete')}</span></td><td><span className="soft-tag">{tUI(order.paymentMethod)}</span></td><td className="table-price">{money(order.total)}</td><td>{order.orderType === 'online' && order.status !== 'Complete' ? <button className="text-button" onClick={() => changeOrderStatus(order)}>{tUI('Mark complete')}</button> : <button className="text-button" onClick={() => setReceipt(order)}>{tUI('Receipt')} ↗</button>}</td></tr>)}
            </tbody></table></div>{!matchingOrders.length && <div className="empty-table">{tUI('Your first order will appear here. A good day starts with one.')}</div>}</div>
        </section>;
    }

    function renderOnline() {
        const orderUrl = `${window.location.origin}${window.location.pathname}?order=online`;
        return <section><div className="page-heading"><span className="eyebrow">{tUI('FROM YOUR CAFE TO THEIR CHAT')}</span><h1>{tUI('Online orders.')}</h1><p>{tUI('Let customers share an order with your cafe through Telegram.')}</p></div><div className="online-grid">
            <div className="online-card"><span className="online-icon">↗</span><h2>{tUI('Share a menu order')}</h2><p>{tUI('Share this ordering page with customers. Orders are saved on the cafe server and appear for signed-in staff.')}</p><a className="button button-primary" href={`${window.location.pathname}?order=online`} target="_blank" rel="noreferrer">{tUI('Open customer menu')} ↗</a><button className="button button-outline" onClick={() => navigator.clipboard?.writeText(orderUrl).then(() => notify(tUI('Customer menu link copied.'))).catch(() => notify(tUI('Could not copy the link.')))}>{tUI('Copy customer link')}</button><hr className="online-divider" /><p>{tUI('Or share the current counter order through Telegram.')}</p><button className="button button-primary" onClick={() => setActiveView('pos')}>{tUI('Build an order')} →</button><button className="button button-outline" disabled={!cart.length} onClick={() => shareOrder({ customerName, items: cart, total })}>{tUI('Share current order to Telegram')}</button></div>
            {isAdmin && (isSuperAdmin
                ? <div className="online-card online-setup-card"><span className="eyebrow">{tUI('MANAGER SETUP')}</span><h2>{tUI('Your Telegram bot')}</h2><form onSubmit={updateTelegramName}><label className="field-label">{tUI('Bot username')}<div className="telegram-input"><span>t.me/</span><input className="text-field" name="username" defaultValue={settings.telegramBotUsername} placeholder="your_cafe_bot" /></div></label><button className="button button-dark">{tUI('Save bot username')}</button></form>{settings.telegramBotUsername && <a className="button button-outline" href={`https://t.me/${settings.telegramBotUsername}`} target="_blank" rel="noreferrer">{tUI('Open your bot')} ↗</a>}</div>
                : <div className="online-card online-setup-card"><span className="eyebrow">{tUI('TELEGRAM')}</span><h2>{tUI('Your Telegram bot')}</h2><p className="muted-copy">{tUI('Managed by Super Admin. Shop admins cannot change bot settings.')}</p>{activeShop?.telegramBotUsername && activeShop?.telegramBotReady && <a className="button button-outline" href={`https://t.me/${String(activeShop.telegramBotUsername).replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '')}`} target="_blank" rel="noreferrer">{tUI('Open your bot')} ↗</a>}</div>
            )}
        </div><div className="notice notice-warm online-warning"><strong>{tUI('Telegram integration note')}</strong><span>{tUI('Telegram opens its share screen; a person must select the bot and send the message.')}</span></div></section>;
    }

    function renderPublicOrder() {
        if (onlineConfirmation) return <section className="customer-order-success"><span className="success-mark">✓</span><span className="eyebrow">{tUI('ORDER RECEIVED')}</span><h1>{language === 'km' ? `សូមអរគុណ, ${onlineConfirmation.customerName}!` : `Thanks, ${onlineConfirmation.customerName}!`}</h1><p>{tUI('has been sent to the cafe.')}</p><p className="muted-copy">{tUI('To alert the cafe in Telegram, tap below and choose your cafe bot in Telegram.')}</p><button className="button button-primary" onClick={() => shareOrder(onlineConfirmation)}>{tUI('Message the cafe on Telegram')} ↗</button><a className="text-button customer-back-link" href="?order=online">{tUI('Place another order')}</a></section>;
        return <>
            <section className="customer-order-content"><div className="page-heading"><span className="eyebrow">{tUI('FRESH FROM OUR CAFE')}</span><h1>{tUI('Your favorites, delivered to the counter.')}</h1><p>{tUI("Choose your treats and leave your name. We'll confirm the order with you.")}</p></div>
                <div className="customer-order-layout"><div className="product-grid customer-product-grid">{filteredProducts.map(product => <ProductCard key={product.id} product={product} onAdd={addToCart} unavailableLabel={tUI('Sold out')} language={language} />)}{!filteredProducts.length && <div className="empty-state"><h3>{tUI('Our menu is taking a little break')}</h3><p>{tUI('Please check back soon.')}</p></div>}</div><aside className="order-panel customer-checkout">{renderCart(true)}</aside></div>
            </section>
        </>;
    }

    function modal() {
        if (productDraft) return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setProductDraft(null); }}><section className="modal-card" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">{tUI('A NEW FAVORITE')}</span><h2>{tUI(productDraft.id ? 'Edit product' : 'Add to the menu')}</h2></div><button className="icon-button" onClick={() => setProductDraft(null)}>×</button></div><form onSubmit={saveProduct}><div className="form-grid"><label className="field-label field-full">{tUI('Product name')}<input className="text-field" name="name" defaultValue={productDraft.name} required maxLength="80" /></label><label className="field-label">{tUI('Category')}<select className="text-field" name="category" defaultValue={productDraft.category || ''} required><option value="" disabled>{tUI('Select a category')}</option>{categories.map(item => <option key={item} value={item}>{tUI(item)}</option>)}</select></label><label className="field-label">{tUI('Price (USD)')}<input className="text-field" type="number" name="price" defaultValue={productDraft.price} min="0.01" step="0.01" required /><small>{tUI('KHR display uses the current exchange rate.')}: 1 USD = {Number(settings.exchangeRate ?? KHR_PER_USD).toLocaleString('en-US')} KHR</small></label><label className="field-label field-full">{tUI('Barcode')}<input className="text-field" name="barcode" defaultValue={productDraft.barcode || ''} inputMode="numeric" pattern="[0-9]{13}" maxLength="13" placeholder={tUI('Generated automatically if left blank')} /><small>{tUI('Use a 13-digit EAN barcode, or leave blank to generate one.')}</small></label><label className="field-label field-full">{tUI('Short description')}<input className="text-field" name="description" defaultValue={productDraft.description} maxLength="120" /></label><label className="field-label field-full">{tUI('Product image URL')}<input className="text-field" type="url" name="image" defaultValue={productDraft.image} required /></label><label className="checkbox-label field-full"><input type="checkbox" name="available" defaultChecked={productDraft.available} /> {tUI('Available to order')}</label></div><div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setProductDraft(null)}>{tUI('Cancel')}</button><button className="button button-primary" disabled={!categories.length}>{tUI(productDraft.id ? 'Save changes' : 'Add product')}</button></div></form></section></div>;
        if (userDraft) return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setUserDraft(null); }}><section className="modal-card" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">{tUI('YOUR GOOD PEOPLE')}</span><h2>{tUI(userDraft.id ? 'Update cashier' : 'Add a cashier')}</h2></div><button className="icon-button" onClick={() => setUserDraft(null)}>×</button></div><form onSubmit={saveUser}><label className="field-label">{tUI('Full name')}<input className="text-field" name="name" defaultValue={userDraft.name} required maxLength="80" /></label><label className="field-label">{tUI('Login email')}<input className="text-field" type="email" name="email" defaultValue={userDraft.email} required /></label><label className="field-label">{tUI('Password')}<input className="text-field" type="password" name="password" placeholder={tUI(userDraft.id ? 'Leave blank to keep current password' : 'At least 6 characters')} /></label>{userDraft.id && <label className="checkbox-label"><input type="checkbox" name="active" defaultChecked={userDraft.active !== false} /> {tUI('Account can sign in')}</label>}<div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setUserDraft(null)}>{tUI('Cancel')}</button><button className="button button-primary">{tUI(userDraft.id ? 'Save cashier' : 'Create account')}</button></div></form></section></div>;
        if (receipt) return <div className="modal-backdrop receipt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setReceipt(null); }}><section className="receipt-card" role="dialog" aria-modal="true"><div className="receipt-top"><Logo /><button className="icon-button no-print" onClick={() => setReceipt(null)}>×</button></div><div className="receipt-title"><span className="eyebrow">{tUI('MADE WITH A LITTLE LOVE')}</span><h2>{tUI('Thank you!')}</h2><p>{new Date(receipt.createdAt).toLocaleString(language === 'km' ? 'km-KH' : 'en-US')}</p></div><div className="receipt-meta"><span>{tUI('Invoice')}</span><strong>{receipt.invoice}</strong><span>{tUI('Customer')}</span><strong>{receipt.customerName || tUI('Walk-in')}</strong></div><div className="receipt-lines">{receipt.items.map((item, index) => <div className="receipt-line" key={item.orderItemId ?? `${item.id}-${index}`}><span>{item.quantity} × {tUI(item.name)}{item.promotionName && <small className="receipt-promotion-note">{item.promotionName} · {item.discountPercent}% {tUI('OFF')}</small>}</span><strong>{money(item.price * item.quantity)}</strong></div>)}</div><div className="receipt-totals"><div><span>{tUI('Subtotal')}</span><span>{money(receipt.subtotal)}</span></div><div><span>{tUI('Tax')} ({taxRate}%)</span><span>{money(receipt.tax)}</span></div><div className="receipt-total"><strong>{tUI('Total')}</strong><strong>{money(receipt.total)}</strong></div></div><div className="receipt-footer">{tUI('Paid by')} {tUI(receipt.paymentMethod)}<br />{tUI('Have a lovely day. Come back soon!')}</div><button className="button button-primary button-wide no-print" onClick={() => window.print()}>{tUI('Print receipt')}</button></section></div>;
        return null;
    }

    const componentApp = {
        language, changeLanguage, currency, changeCurrency, theme, changeTheme, bgSettings, changeBgSettings, applyBgAsDefault, resetBgSettings, tUI, translate: text => t(text, language), auth, setAuth, login, loginPending, authMessage, setAuthMessage,
        khmerWeekdays, khmerShortWeekdays, search, setSearch, categories, categoryRecords, setCategoryRecords, categoriesChanged, category, setCategory, products, categoriesLabel,
        filteredProducts, addToCart, cartCount, cart, customerName, setCustomerName, customerPhone, setCustomerPhone,
        sendCustomerBotInvoice, setSendCustomerBotInvoice,
        changeQuantity, clearCart, removeCartItem, total, subtotal, tax, taxRate, paymentMethod, setPaymentMethod, submitOrder, orderPending, money, shiftIsOpen,
        currentUser, activeShop, permissions, isSuperAdmin,
        onEnterShop: handleEnterShop,
        onExitShop: handleExitShop,
        onShopUpdated: setActiveShop,
        onUpgradeClick: info => setUpgradePrompt(info),
        setActiveView: navigateView, windowLocationPath: window.location.pathname, dashboard, newOnlineCount, lowStockCount,
        onLowStockCountChange: count => setDashboard(prev => (prev?.lowStockCount === count ? prev : { ...prev, lowStockCount: count })),
        productRevision, userRevision, orderRevision, reportRevision: orderRevision, refreshMenuPricing, bilingualSearchTerms,
        orders, setProductDraft, setProducts, deleteProduct, toggleProductAvailability, setUsers,
        toggleUserActive, deleteUser, initials,
        reportDate, setReportDate, changeOrderStatus, setReceipt, printRecord: (type, record) => setRecordToPrint({ type, record }),
        printRecords: (type, records, currentPage, total, context = '', summary = false, summaryHeader = null) => setRecordToPrint({ type, records, currentPage, total, context, summary, summaryHeader }),
        recordToPrint, setRecordToPrint, profileOpen, setProfileOpen, profileSaved: setCurrentUser, openRoleProfile,
        setOrderDraft, orderDraft, deleteOrder, orderSaved,
        windowOrigin: window.location.origin, windowPath: window.location.pathname, isAdmin, settings, updateTelegramName, updateTaxRate, updateExchangeRate,
        shareOrder, getTelegramBotUrl, buildTelegramOrderText, notify, onlineConfirmation, notice, productDraft, saveProduct,
        userDraft, setUserDraft, saveUser, receipt,
        loyaltyCard, attachLoyaltyCard, lookupLoyaltyCard, clearLoyaltyCard,
        loyaltyRewardId, setLoyaltyRewardId, selectedLoyaltyReward, loyaltyDiscount,
        publicOrderMode, digitalMenuMode,
        appBranding, onAppBrandingChange: handleAppBrandingChange
    };

    const routeFallback = (
        <div role="status" aria-live="polite" style={{ padding: '2rem', textAlign: 'center', opacity: 0.75 }}>
            {tUI('Loading...')}
        </div>
    );

    if (attendanceRoute) {
        return <Suspense fallback={routeFallback}><StaffAttendanceKioskPage slug={attendanceRoute.slug} app={componentApp} /></Suspense>;
    }

    if (menuHubRoute) {
        return <Suspense fallback={routeFallback}><MenuHubPage slug={menuHubRoute.slug} app={componentApp} /></Suspense>;
    }

    if (tenantMenuRoute) {
        return <Suspense fallback={routeFallback}><TenantMenuPage slug={tenantMenuRoute.slug} tableCode={tenantMenuRoute.tableCode} app={componentApp} /></Suspense>;
    }

    if (digitalMenuMode) return <Suspense fallback={routeFallback}><DigitalMenuPage app={componentApp} /></Suspense>;

    if (shopBlockedError) {
        return (
            <main className="customer-order-shell saas-tenant-state">
                <section className="panel-card saas-blocked-card">
                    <AlertTriangle size={40} className="saas-warning-icon" />
                    <h1>{shopBlockedError.code === 'SHOP_EXPIRED' ? tUI('Subscription Expired') : tUI('Shop Suspended')}</h1>
                    <p>{shopBlockedError.message}</p>
                    <button type="button" className="button button-primary" onClick={logout}>{tUI('Sign out')}</button>
                </section>
            </main>
        );
    }

    if (!currentUser) return <AuthPage app={componentApp} />;

    if (publicOrderMode && (currentUser.role === 'admin' || currentUser.role === 'cashier')) {
        return <Suspense fallback={routeFallback}><PublicOrderPage app={componentApp} /></Suspense>;
    }

    const navItems = [
        ['super-admin', 'Platform Console', Building2, 'super'],
        ['super-admin-profile', 'Owner Profile', ShieldCheck, 'super'],
        ['error-monitor', 'Error Monitor', AlertTriangle, 'super'],
        ['dashboard', 'Dashboard', LayoutDashboard, true],
        ['pos', 'Point of sale', Store, false],
        ['shift', shiftIsOpen ? 'Close shift' : 'Open shift', shiftIsOpen ? Lock : Unlock, false],
        ['loyalty', 'Save points', Star, false],
        ['orders', 'Order history', ReceiptText, false],
        ['shift-history', 'Shift history', History, true],
        ['products', 'Products', Package, true],
        ['categories', 'Categories', Tags, true],
        ['promotions', 'Promotions', Percent, true],
        ['slides', 'Promo Slides', Image, true],
        ['stock-alerts', 'Stock Alerts', Crown, true],
        ['users', 'Cashier accounts', Users, true],
        ['staff', 'Staff & Attendance', UserCheck, true],
        ['tax', 'Manage tax', Calculator, true],
        ['reports', 'Reports', BarChart3, true],
        ['finance', 'Income & Spending', Wallet, true],
        ['online', 'Online orders', Globe, false],
        ['admin-profile', 'Shop & Profile', ShieldCheck, true],
        ['cashier-profile', 'My Profile', User, false]
    ];
    const adminNavGroups = [
        { key: 'sales', label: 'Sales & history', Icon: ReceiptText, items: ['dashboard', 'loyalty', 'orders', 'shift-history', 'reports', 'finance', 'online'] },
        { key: 'menu', label: 'Menu management', Icon: Package, items: ['products', 'categories', 'promotions', 'slides', 'stock-alerts'] },
        { key: 'team', label: 'Team & settings', Icon: Users, items: ['users', 'staff', 'tax', 'admin-profile'] }
    ];
    const titles = {
        'super-admin': 'Super Admin Console',
        'super-admin-profile': 'Super Admin Profile',
        'error-monitor': 'Error Monitor',
        'admin-profile': 'Profile & Shop Settings',
        'cashier-profile': 'My Profile',
        dashboard: 'Dashboard',
        pos: 'Point of sale',
        loyalty: 'Save points',
        orders: 'Order history',
        'shift-history': 'Shift history',
        products: 'Products',
        categories: 'Categories',
        promotions: 'Promotions',
        slides: 'Promo Slides',
        'stock-alerts': 'Stock Alerts',
        users: 'Cashier accounts',
        staff: 'Staff & Attendance',
        tax: 'Manage tax',
        reports: 'Reports',
        finance: 'Income & Spending',
        online: 'Online orders'
    };
    const pages = {
        'super-admin': () => <SuperAdminConsole app={componentApp} />,
        'super-admin-profile': () => <SuperAdminProfilePage app={componentApp} />,
        'error-monitor': () => isSuperAdmin ? <ErrorMonitorPage app={componentApp} /> : null,
        'admin-profile': () => <AdminProfilePage app={componentApp} />,
        'cashier-profile': () => <CashierProfilePage app={componentApp} />,
        dashboard: () => <DashboardPage app={componentApp} />,
        pos: () => <PosPage app={componentApp} />,
        loyalty: () => <SavePointsPage app={componentApp} />,
        products: () => <ProductsPage app={componentApp} />,
        categories: () => <CategoriesPage app={componentApp} />,
        promotions: () => <PromotionsPage app={componentApp} />,
        slides: () => <SlidesPage app={componentApp} />,
        'stock-alerts': () => <StockAlertsPage app={componentApp} />,
        users: () => <UsersPage app={componentApp} />,
        staff: () => <StaffManagementPage app={componentApp} />,
        tax: () => <TaxPage app={componentApp} />,
        reports: () => <ReportsPage app={componentApp} />,
        finance: () => <FinancePage app={componentApp} />,
        orders: () => <OrdersPage app={componentApp} />,
        'shift-history': () => <ShiftHistoryPage app={componentApp} />,
        online: () => <OnlinePage app={componentApp} />
    };
    function renderNavItem([key, label, Icon]) {
        return <button key={key} className={`nav-link${view === key ? ' active' : ''}${key === 'shift' ? ' shift-nav-link' : ''}${key === 'shift' && shiftIsOpen ? ' shift-nav-link-open' : ''}`} onClick={() => key === 'shift' ? toggleShift() : navigateView(key)} title={tUI(label)} aria-label={tUI(label)}><span className="nav-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.85} /></span><span className="nav-label">{tUI(label)}</span>{key === 'online' && newOnlineCount > 0 && <span className="nav-pill">{newOnlineCount}</span>}{key === 'stock-alerts' && lowStockCount > 0 && (activeShop?.plan === 'pro' || isSuperAdmin) && <span className="nav-pill nav-pill-alert">{lowStockCount}</span>}</button>;
    }
    function openRoleProfile() {
        if (isSuperAdmin && !activeShop) navigateView('super-admin-profile');
        else if (isAdmin) navigateView('admin-profile');
        else if (isCashier) navigateView('cashier-profile');
        else setProfileOpen(true);
    }
    function toggleOnlineSound() {
        unlockAudio();
        setOnlineSoundEnabled(previous => {
            const next = !previous;
            if (next) playAlertTestSound();
            else stopOnlineOrderAlertSound();
            return next;
        });
    }
    function confirmOnlineOrderAlert() {
        stopOnlineOrderAlertSound();
        const targetOrder = Array.isArray(onlineOrderAlert?.orders) ? onlineOrderAlert.orders[0] || null : null;
        setOnlineOrderAlert(null);
        setActiveView('orders');
        setOrderRevision(previous => previous + 1);
        if (targetOrder) {
            setReceipt(targetOrder);
        }
        notify(tUI('Order confirmed.'));
    }
    function viewOnlineOrdersFromAlert() {
        stopOnlineOrderAlertSound();
        setOnlineOrderAlert(null);
        setActiveView('orders');
    }
    const alertOrders = Array.isArray(onlineOrderAlert?.orders) ? onlineOrderAlert.orders : [];
    const mobileFooterItems = isSuperAdmin && !activeShop
        ? [
            { key: 'super-admin', label: 'Console', Icon: Building2 },
            { key: 'super-admin-profile', label: 'Profile', Icon: ShieldCheck },
            { key: 'menu', label: 'Menu', Icon: Menu }
        ]
        : isAdmin
            ? [
                { key: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
                { key: 'pos', label: 'POS', Icon: Store },
                { key: 'online', label: 'Online orders', Icon: Globe, badge: newOnlineCount },
                { key: 'orders', label: 'Orders', Icon: ReceiptText },
                { key: 'menu', label: 'Menu', Icon: Menu }
            ]
            : [
                { key: 'pos', label: 'POS', Icon: Store },
                { key: 'online', label: 'Online orders', Icon: Globe, badge: newOnlineCount },
                { key: 'orders', label: 'Orders', Icon: ReceiptText },
                { key: 'loyalty', label: 'Save points', Icon: Star },
                { key: 'menu', label: 'Menu', Icon: Menu }
            ];
    const directFooterKeys = new Set(mobileFooterItems.filter(item => item.key !== 'menu').map(item => item.key));
    function handleMobileFooterClick(key) {
        if (key === 'menu') {
            setMobileMenuOpen(open => !open);
            return;
        }
        setMobileMenuOpen(false);
        setMobileBarsHidden(false);
        if (view === key) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        navigateView(key);
    }
    return <div className={`app-shell has-mobile-footer${mobileBarsHidden && !mobileMenuOpen ? ' mobile-bars-hidden' : ''}`}>
        <BackgroundLayer settings={bgSettings} />
        {notice && <div className="toast-message" role="status">{tUI(notice)}</div>}
        {onlineOrderAlert && <div className="modal-backdrop online-alert-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="online-alert-modal-title">
            <section className="online-alert-modal-card">
                <header className="online-alert-modal-head">
                    <span className="online-order-alert-icon" aria-hidden="true"><BellRing size={22} strokeWidth={2.2} /></span>
                    <div className="online-alert-modal-heading">
                        <h2 id="online-alert-modal-title">{tUI('New online order')} <span className="online-alert-count-badge">{onlineOrderAlert.count}</span></h2>
                        <p>{tUI('Please review and confirm')}</p>
                    </div>
                    <button type="button" className="button button-utility button-small" onClick={() => { unlockAudio(); playOnlineOrderAlertSound(); }} title={tUI('Ring')} aria-label={tUI('Ring')}><Volume2 size={16} strokeWidth={2} /></button>
                </header>
                {alertOrders.length > 0 && <div className="online-alert-order-list">
                    {alertOrders.map(order => {
                        const orderItems = Array.isArray(order.items) ? order.items : [];
                        const itemCount = orderItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
                        return <article className="online-alert-order-card" key={order.id || order.invoice}>
                            <div className="online-alert-order-head">
                                <strong className="invoice-number">{order.invoice}</strong>
                                <span className="online-alert-order-time">
                                    <Clock size={13} strokeWidth={2} aria-hidden="true" />
                                    {order.createdAt ? new Date(order.createdAt).toLocaleTimeString(language === 'km' ? 'km-KH' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : ''}
                                </span>
                            </div>
                            <div className="online-alert-order-meta">
                                <span className="icon-text-inline"><User size={14} strokeWidth={1.9} aria-hidden="true" /><strong>{order.customerName || tUI('Online customer')}</strong></span>
                                {order.customerPhone && <span className="icon-text-inline"><Phone size={13} strokeWidth={1.9} aria-hidden="true" />{order.customerPhone}</span>}
                            </div>
                            {orderItems.length > 0 && <ul className="online-alert-order-items">
                                {orderItems.map((item, idx) => <li key={item.orderItemId ?? `${item.id || item.name}-${idx}`}>
                                    <span>{item.quantity} × {t(item.name, language)}</span>
                                    <strong>{money(Number(item.price || 0) * Number(item.quantity || 1))}</strong>
                                </li>)}
                            </ul>}
                            <div className="online-alert-order-foot">
                                <span className="online-alert-order-pay icon-text-inline">
                                    <ShoppingBag size={13} strokeWidth={1.9} aria-hidden="true" />
                                    {itemCount} {tUI('items')} · {tUI(order.paymentMethod || 'Pay at cafe')}
                                </span>
                                <strong className="online-alert-order-total">{money(order.total || 0)}</strong>
                            </div>
                        </article>;
                    })}
                </div>}
                <footer className="online-alert-modal-actions">
                    <button type="button" className="button button-utility" onClick={viewOnlineOrdersFromAlert}>
                        <span>{tUI('View')}</span>
                    </button>
                    <button type="button" className="button button-pay online-alert-confirm-btn" onClick={confirmOnlineOrderAlert} autoFocus>
                        <CheckCircle2 size={18} strokeWidth={2.2} aria-hidden="true" />
                        <span>{tUI('Confirm')}</span>
                    </button>
                </footer>
            </section>
        </div>}
        <aside className={`sidebar${sidebarExpanded ? '' : ' sidebar-compact'}${mobileMenuOpen ? ' sidebar-open' : ''}`}>
            <div className="sidebar-brand-row"><Logo shop={activeShop} /><button type="button" className="icon-button sidebar-toggle" onClick={() => setSidebarExpanded(expanded => !expanded)} aria-label={tUI(sidebarExpanded ? 'Collapse navigation' : 'Expand navigation')} title={tUI(sidebarExpanded ? 'Collapse navigation' : 'Expand navigation')} aria-expanded={sidebarExpanded}>{sidebarExpanded ? <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" /> : <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />}</button></div>
            <div className="sidebar-menu"><div className="sidebar-label">{tUI(isSuperAdmin && !activeShop ? 'PLATFORM' : 'WORKSPACE')}</div><nav className="side-nav" aria-label={tUI('Main navigation')}>
                {isSuperAdmin && !activeShop ? (
                    navItems.filter(([, , , scope]) => scope === 'super').map(renderNavItem)
                ) : isAdmin ? <>
                    {isSuperAdmin && renderNavItem(navItems.find(([key]) => key === 'super-admin'))}
                    {isSuperAdmin && renderNavItem(navItems.find(([key]) => key === 'error-monitor'))}
                    {renderNavItem(navItems.find(([key]) => key === 'pos'))}
                    {renderNavItem(navItems.find(([key]) => key === 'shift'))}
                    {adminNavGroups.map(group => {
                        const GroupIcon = group.Icon;
                        return <div className="nav-group" key={group.key}>
                            <button type="button" className={`nav-group-button${group.items.includes(view) ? ' contains-active' : ''}`} onClick={() => setExpandedAdminGroup(expandedAdminGroup === group.key ? '' : group.key)} title={tUI(group.label)} aria-expanded={expandedAdminGroup === group.key} aria-controls={`nav-group-${group.key}`}><span className="nav-icon" aria-hidden="true"><GroupIcon size={19} strokeWidth={1.85} /></span><span className="nav-label">{tUI(group.label)}</span><span className="nav-group-chevron" aria-hidden="true">{expandedAdminGroup === group.key ? <ChevronDown size={16} strokeWidth={2} /> : <ChevronRight size={16} strokeWidth={2} />}</span></button>
                            {expandedAdminGroup === group.key && <div className="nav-group-items" id={`nav-group-${group.key}`}>{group.items.map(key => renderNavItem(navItems.find(([itemKey]) => itemKey === key)))}</div>}
                        </div>;
                    })}
                </> : navItems.filter(([, , , admin]) => admin === false).map(renderNavItem)}
            </nav></div><div className="sidebar-bottom"><PWAInstallButton tUI={tUI} appBranding={appBranding} variant="sidebar" compact={!sidebarExpanded} /><div className="profile-row"><button type="button" className="profile-avatar-button" onClick={openRoleProfile} title={tUI('Manage profile')} aria-label={tUI('Manage profile')}><UserAvatar user={currentUser} /></button><div className="profile-copy"><strong>{currentUser.name}</strong><span>{tUI(currentUser.role)}</span></div><button type="button" className="icon-button" onClick={openRoleProfile} title={tUI('Manage profile')} aria-label={tUI('Manage profile')}><Pencil size={16} strokeWidth={1.85} aria-hidden="true" /></button><button type="button" className="icon-button logout-button danger-icon" onClick={logout} title={tUI('Log out')} aria-label={tUI('Log out')}><LogOut size={16} strokeWidth={1.85} aria-hidden="true" /></button></div></div></aside>
        {mobileMenuOpen && <div className="mobile-backdrop" onClick={() => setMobileMenuOpen(false)} />}
        <section className={`main-area${sidebarExpanded ? '' : ' main-area-compact'}`}>
            {isSuperAdmin && activeShop && (
                <div className="saas-support-banner" role="status">
                    <span>
                        <ShieldCheck size={15} aria-hidden="true" />
                        {' '}{tUI('Support mode')}: <strong>{activeShop.name}</strong> ({activeShop.plan?.toUpperCase()})
                    </span>
                    <button type="button" className="button button-outline button-small" onClick={handleExitShop}>
                        {tUI('Exit shop view')}
                    </button>
                </div>
            )}
            <header className={`topbar${view === 'pos' ? ' topbar-pos' : ''}`}><button type="button" className="icon-button mobile-menu-button" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={tUI('Open menu')}><Menu size={20} strokeWidth={1.85} aria-hidden="true" /></button>{view !== 'pos' && <div className="breadcrumb"><span>{activeShop?.name || 'Goodday SaaS'}</span>{activeShop?.plan && <span className={`saas-plan-badge saas-topbar-plan${activeShop.plan === 'pro' ? ' is-pro' : ''}`}>{activeShop.plan === 'pro' ? 'Pro' : 'Starter'}</span>}<span className="breadcrumb-slash">/</span><strong>{tUI(titles[view])}</strong></div>}<div className="topbar-right">{view !== 'pos' && <span className="today-label"><Calendar size={14} strokeWidth={1.9} aria-hidden="true" /><span>{new Date().toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span></span>}{(!isSuperAdmin || activeShop) && <div className={`topbar-shift-status${shiftIsOpen ? ' is-open' : ' is-closed'}`} title={shiftIsOpen ? `${tUI('Shift is open')} · ${tUI('Started')} ${new Date(openShift.openedAt).toLocaleTimeString()}` : tUI('Shift is closed')}><span className={`status-dot${shiftIsOpen ? ' status-dot-open' : ''}`} aria-hidden="true" /><strong>{tUI(shiftIsOpen ? 'Shift is open' : 'Shift is closed')}</strong>{shiftIsOpen && <><span className="shift-status-sep" aria-hidden="true">·</span><small>{new Date(openShift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></>}</div>}<BackgroundSettingsPopover settings={bgSettings} onChange={changeBgSettings} onApplyDefault={applyBgAsDefault} onReset={resetBgSettings} canSetDefault={isSuperAdmin || isAdmin} tUI={tUI} /><SoundSettingsPopover onlineSoundEnabled={onlineSoundEnabled} onToggleOnlineSound={toggleOnlineSound} tUI={tUI} /><ThemeSwitch theme={theme} onChange={changeTheme} label={tUI(theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} /><CurrencySwitch currency={currency} onChange={changeCurrency} label={tUI('Currency')} /><LanguageSwitch language={language} onChange={changeLanguage} label={tUI('Language')} /><button type="button" className="profile-avatar-button" onClick={openRoleProfile} title={tUI('Manage profile')} aria-label={tUI('Manage profile')}><UserAvatar user={currentUser} className="top-avatar" /></button></div></header><div className="content-area"><Suspense fallback={routeFallback}>{pages[view]?.()}</Suspense></div></section>
        <nav className="mobile-bottom-nav" aria-label={tUI('Main navigation')}>
            {mobileFooterItems.map(({ key, label, Icon, badge }) => {
                const isMenu = key === 'menu';
                const isActive = isMenu ? (mobileMenuOpen || !directFooterKeys.has(view)) : (!mobileMenuOpen && view === key);
                const badgeCount = Number(badge || 0);
                return <button
                    key={key}
                    type="button"
                    className={`mobile-bottom-nav-item${isActive ? ' active' : ''}`}
                    onClick={() => handleMobileFooterClick(key)}
                    aria-label={tUI(isMenu && mobileMenuOpen ? 'Close menu' : label)}
                    aria-current={!isMenu && view === key ? 'page' : undefined}
                    aria-expanded={isMenu ? mobileMenuOpen : undefined}
                >
                    <span className="mobile-bottom-nav-icon" aria-hidden="true">
                        <Icon size={21} strokeWidth={isActive ? 2.25 : 1.85} />
                        {badgeCount > 0 && <span className="mobile-bottom-nav-badge">{badgeCount > 99 ? '99+' : badgeCount}</span>}
                    </span>
                    <span className="mobile-bottom-nav-label">{tUI(label)}</span>
                </button>;
            })}
        </nav>
        <Modals app={componentApp} />
        <UpgradePromptModal open={Boolean(upgradePrompt)} info={upgradePrompt} onClose={() => setUpgradePrompt(null)} tUI={tUI} />
    </div>;
}

const rootElement = document.getElementById('root');
if (!window.__gooddayRootState || window.__gooddayRootState.createRoot !== createRoot || window.__gooddayRootState.container !== rootElement) {
    if (window.__gooddayRootState?.root) {
        try { window.__gooddayRootState.root.unmount(); } catch {}
    }
    if (window.__gooddayRoot) {
        try { window.__gooddayRoot.unmount(); } catch {}
        delete window.__gooddayRoot;
    }
    window.__gooddayRootState = {
        root: createRoot(rootElement),
        createRoot,
        container: rootElement
    };
}
window.__gooddayRootState.root.render(<ErrorMonitorBoundary><App /></ErrorMonitorBoundary>);
if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        window.__gooddayErrorMonitorState?.stop?.();
        delete window.__gooddayErrorMonitorState;
        if (window.__gooddayRootState?.root) {
            try { window.__gooddayRootState.root.unmount(); } catch {}
            window.__gooddayRootState = null;
        }
    });
}
