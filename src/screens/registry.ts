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

export type ScreenProps = { params: Record<string, any>; route?: any };

export const SCREENS: Record<string, React.ComponentType<ScreenProps>> = {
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

export type TabDef = { id: string; title: L10n; icon: IconName; plus?: string };
const me: TabDef = { id: 'me', title: { en: 'Me', ar: 'حسابي' }, icon: 'user' };

/** Bottom tabs (side menu on store tablets). */
export function tabsFor(role: Role, store?: Store): TabDef[] {
  if (role === 'store' && store) {
    const t: TabDef[] = [
      { id: 'storeToday', title: { en: 'Today', ar: 'اليوم' }, icon: 'home' },
      { id: 'storeOrders', title: { en: 'Orders', ar: 'الطلبات' }, icon: 'receipt' },
    ];
    if (store.sells !== 'products') t.push({ id: 'storeCalendar', title: { en: 'Calendar', ar: 'التقويم' }, icon: 'clock' });
    t.push({ id: 'storeProducts', title: { en: 'Products', ar: 'المنتجات' }, icon: 'box' });
    t.push({ id: 'storeMore', title: { en: 'More', ar: 'المزيد' }, icon: 'list' });
    return t;
  }
  if (role === 'admin') {
    return [
      { id: 'adminHome', title: { en: 'Dashboard', ar: 'اللوحة' }, icon: 'chart' },
      { id: 'adminStores', title: { en: 'Stores', ar: 'المتاجر' }, icon: 'store' },
      { id: 'adminPayments', title: { en: 'Payments', ar: 'المدفوعات' }, icon: 'tag' },
      { id: 'adminRefunds', title: { en: 'Refunds', ar: 'الاسترداد' }, icon: 'receipt' },
      { id: 'adminReports', title: { en: 'Reports', ar: 'البلاغات' }, icon: 'flag' },
      me,
    ];
  }
  return [
    { id: 'home', title: { en: 'Home', ar: 'الرئيسية' }, icon: 'home' },
    { id: 'chats', title: { en: 'Chats', ar: 'المحادثات' }, icon: 'chat' },
    { id: 'sell', title: { en: 'Post', ar: 'نشر' }, icon: 'plus', plus: 'postEdit' },
    { id: 'orders', title: { en: 'Orders', ar: 'طلباتي' }, icon: 'receipt' },
    me,
  ];
}
