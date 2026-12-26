import type React from 'react';
import type { L10n, Role, Store } from '../data/types';
import type { IconName } from '../ui/Icon';
import { AdminHome, AdminRefunds, AdminReports, AdminUsers } from './admin';
import { Otp, Signup, Welcome } from './auth';
import { HoursEdit } from './hours';
import { StoreTerms, UserTerms } from './terms';
import { ChatThread, Chats } from './chat';
import { Home } from './home';
import { HoldAsk, HoldScreen, ItemPage } from './item';
import { Bookings, EditProfile, Help, Me, Notices, Purchases, Saved } from './me';
import { ConfirmSale, OrderDetail, Orders, RefundChoice } from './orders';
import { StoreCalendar, StoreMore, StoreOrders } from './owner';
import { StoreProducts } from './products';
import { ProductEdit } from './productedit';
import { ProductPage } from './productpage';
import { StoreToday } from './storehome';
import { Booking } from './booking';
import { StaffEdit, StaffList, StorePageEdit, StoreReviews, StoreSales, StoreSettings } from './owner2';
import { Balance, MyPost, MyPosts, PostEdit, ReviewClaim, Sold, SoldPrice, WhoBought } from './seller';
import { AdminPayment, AdminPayments } from './payments';
import { Cart, Checkout, StorePage } from './store';
import { HoldHelp } from './paybits';
import { StoreDiscounts } from './discounts';
import { AdminStoreReview, AdminStoresV2 } from './adminreview';
import { Wizard } from './wizard';
import { MarketHome } from './mhome';
import { ComingSoon } from './msoon';
import { PostEdit2 } from './mpost';
import { MyPost2, MyPosts2, NiceSale, SoldPrice2, WhoBought2 } from './msell';
import { Help2, MarketTerms, Me2, Privacy, Purchases2, SavedSearches, SellerProfile } from './mme';
import { CheckEmail, EmailAuth, ForgotPassword, NewPassword, ServerSignup, ServerWelcome } from './sauth';
import { CompleteProfile, SignInHome } from './signin';
import { AlertsPage, NotificationSettings, PushAsk } from './alertsui';
import { SaleClaim } from './buyersale';
import { AdminDeny, AdminWords } from './madmin2';
import { LoginGate } from './logingate';
import { AvatarCrop } from './avatar';
import { AdminNotice } from './adminnotice';
import { AdminChat, AdminReport, AdminReports3 } from './madminreports';
import { ChangeEmail, ChangePassword, ForgotPassword2, NewPassword2, VerifyCode } from './codes';
import { AddPhone, ServerEditProfile } from './sprofile';
import { AdminTicket, AdminTickets, ContactUs, MyTickets, NewTicket, TicketThread } from './mcontact';
import { BlockedUsers, HelpPage, PrivacyPage, TermsPage, TermsUpdate } from './mprivacy';
import { isServer } from '../data/mode';
import { AdminDash2, AdminInterest, AdminPosts, AdminReports2, AdminSettings, AdminUser, AdminUsers2 } from './madmin';

export type ScreenProps = { params: Record<string, any>; route?: any };

const BASE: Record<string, React.ComponentType<ScreenProps>> = {
  welcome: Welcome, otp: Otp, signup: Signup, terms: UserTerms, storeTerms: StoreTerms,
  home: Home, item: ItemPage, pay: HoldAsk, hold: HoldScreen, chats: Chats, chat: ChatThread,
  orders: Orders, orderDetail: OrderDetail, storeOrder: OrderDetail, confirmSale: ConfirmSale, refund: RefundChoice,
  store: StorePage, book: Booking, checkout: Checkout, cart: Cart, product: ProductPage, holdHelp: HoldHelp,
  me: Me, editProfile: EditProfile, help: Help, notices: Notices, saved: Saved, purchases: Purchases, bookings: Bookings,
  myPosts: MyPosts, myPost: MyPost, postEdit: PostEdit, whoBought: WhoBought, soldPrice: SoldPrice, sold: Sold, reviewClaim: ReviewClaim, balance: Balance,
  storeToday: StoreToday, storeOrders: StoreOrders, storeCalendar: StoreCalendar, storeProducts: StoreProducts, storeMore: StoreMore, productEdit: ProductEdit,
  staff: StaffList, staffEdit: StaffEdit, hours: HoursEdit, storePageEdit: StorePageEdit, storeReviews: StoreReviews, storeSales: StoreSales, offers: StoreDiscounts, storeSettings: StoreSettings,
  wizard: Wizard,
  adminHome: AdminHome, adminStores: AdminStoresV2, adminStoreReview: AdminStoreReview, adminRefunds: AdminRefunds, adminReports: AdminReports, adminUsers: AdminUsers, adminPayments: AdminPayments, adminPayment: AdminPayment,
};
/** Marketplace first: these replace the older pages with the same names (the older ones stay in the code). */
const MARKET: Record<string, React.ComponentType<ScreenProps>> = {
  home: MarketHome, postEdit: PostEdit2, myPosts: MyPosts2, myPost: MyPost2, whoBought: WhoBought2, soldPrice: SoldPrice2, niceSale: NiceSale,
  me: Me2, sellerProfile: SellerProfile, savedSearches: SavedSearches, purchases: Purchases2, help: Help2, terms: MarketTerms, privacy: Privacy, comingSoon: ComingSoon,
  avatarCrop: AvatarCrop, adminNotice: AdminNotice,
  notices: AlertsPage, notifSettings: NotificationSettings, completeProfile: CompleteProfile, saleClaim: SaleClaim, loginGate: LoginGate, pushAsk: PushAsk, adminDeny: AdminDeny, adminWords: AdminWords,
  adminDash: AdminDash2, adminPosts: AdminPosts, adminUsers: AdminUsers2, adminUser: AdminUser, adminReports: AdminReports3, adminReport: AdminReport, adminChat: AdminChat, adminInterest: AdminInterest, adminSettings: AdminSettings,
};
/** Real accounts (server mode): email and password instead of demo accounts and the 123456 code. */
const ACCOUNTS: Record<string, React.ComponentType<ScreenProps>> = {
  signupEmail: ServerSignup,
  editProfile: ServerEditProfile, addPhone: AddPhone, help: HelpPage, terms: TermsPage, privacy: PrivacyPage, termsUpdate: TermsUpdate, blockedUsers: BlockedUsers,
  contactUs: ContactUs, newTicket: NewTicket, myTickets: MyTickets, ticket: TicketThread, adminTickets: AdminTickets, adminTicket: AdminTicket,
  // The sign-in page (Apple, Google, Facebook, email) in both modes; "Continue with email" opens Log in / Create account.
  welcome: SignInHome,
  // 6-digit email codes: confirm the account, forgot password, change the email.
  verifyCode: VerifyCode, forgotPassword: ForgotPassword2, newPassword: NewPassword2, changeEmail: ChangeEmail, changePassword: ChangePassword, checkEmail: VerifyCode,
  emailAuth: isServer() ? EmailAuth : Welcome,
  ...(isServer() ? { otp: ServerWelcome, signup: ServerSignup } : {}),
};
export const SCREENS: Record<string, React.ComponentType<ScreenProps>> = { ...BASE, ...MARKET, ...ACCOUNTS };

export type TabDef = { id: string; title: L10n; icon: IconName; plus?: string };
const me: TabDef = { id: 'me', title: { en: 'Me', ar: 'حسابي' }, icon: 'user' };

/** Bottom tabs (side menu on store tablets). */
export function tabsFor(role: Role, store?: Store, open = false): TabDef[] {
  if (role === 'store' && store && open) {
    const t: TabDef[] = [
      { id: 'storeToday', title: { en: 'Today', ar: 'اليوم' }, icon: 'home' },
      { id: 'storeOrders', title: { en: 'Orders', ar: 'الطلبات' }, icon: 'receipt' },
    ];
    if (store.sells !== 'products') t.push({ id: 'storeCalendar', title: { en: 'Calendar', ar: 'التقويم' }, icon: 'clock' });
    t.push({ id: 'storeProducts', title: { en: 'Products', ar: 'المنتجات' }, icon: 'box' });
    t.push({ id: 'storeMore', title: { en: 'More', ar: 'المزيد' }, icon: 'list' });
    return t;
  }
  if (role === 'admin' && !open) {
    // Stores locked: Dashboard, Posts, Users, Reports, Store interest, Settings.
    return [
      { id: 'adminDash', title: { en: 'Dashboard', ar: 'اللوحة' }, icon: 'chart' },
      { id: 'adminPosts', title: { en: 'Posts', ar: 'المنشورات' }, icon: 'grid' },
      { id: 'adminUsers', title: { en: 'Users', ar: 'المستخدمون' }, icon: 'user' },
      { id: 'adminReports', title: { en: 'Reports', ar: 'البلاغات' }, icon: 'flag' },
      { id: 'adminTickets', title: { en: 'Tickets', ar: 'التذاكر' }, icon: 'chat' },
      { id: 'adminSettings', title: { en: 'Settings', ar: 'الإعدادات' }, icon: 'settings' },
    ];
  }
  if (role === 'admin') {
    return [
      { id: 'adminDash', title: { en: 'Dashboard', ar: 'اللوحة' }, icon: 'chart' },
      { id: 'adminPosts', title: { en: 'Posts', ar: 'المنشورات' }, icon: 'grid' },
      { id: 'adminHome', title: { en: 'Dashboard', ar: 'اللوحة' }, icon: 'chart' },
      { id: 'adminStores', title: { en: 'Stores', ar: 'المتاجر' }, icon: 'store' },
      { id: 'adminPayments', title: { en: 'Payments', ar: 'المدفوعات' }, icon: 'tag' },
      { id: 'adminRefunds', title: { en: 'Refunds', ar: 'الاسترداد' }, icon: 'receipt' },
      { id: 'adminReports', title: { en: 'Reports', ar: 'البلاغات' }, icon: 'flag' },
      { id: 'adminSettings', title: { en: 'Settings', ar: 'الإعدادات' }, icon: 'settings' },
    ];
  }
  return [
    { id: 'home', title: { en: 'Home', ar: 'الرئيسية' }, icon: 'home' },
    { id: 'chats', title: { en: 'Chats', ar: 'المحادثات' }, icon: 'chat' },
    { id: 'sell', title: { en: 'Sell', ar: 'بيع' }, icon: 'plus', plus: 'postEdit' },
    { id: 'myPosts', title: { en: 'My posts', ar: 'منشوراتي' }, icon: 'priceTag' },
    ...(open ? [{ id: 'orders', title: { en: 'Orders', ar: 'طلباتي' }, icon: 'receipt' as IconName }] : []),
    me,
  ];
}
