import type React from 'react';
import type { L10n, Role } from '../data/types';
import type { IconName } from '../ui/Icon';
import { Area, Otp, RolePick, Welcome } from './auth';
import { Home } from './home';
import { HoldAsk, HoldScreen, ItemPage } from './item';
import { ChatThread, Chats } from './chat';
import { ConfirmSale, OrderDetail, Orders } from './orders';
import { ReviewPay, StorePage } from './store';
import { Balance, MyPost, MyPosts, PostEdit, ReviewClaim, Sales, Sold, SoldPrice, WhoBought } from './seller';
import { Dashboard, Menu, ProductEdit, StoreOrders } from './owner';
import { AdminOverview, AdminPosts, AdminStores } from './admin';
import { Me, Notices } from './me';

export type ScreenProps = { params: Record<string, any>; route?: any };

export const SCREENS: Record<string, React.ComponentType<ScreenProps>> = {
  welcome: Welcome, otp: Otp, role: RolePick, area: Area,
  home: Home, chats: Chats, orders: Orders, me: Me,
  item: ItemPage, pay: HoldAsk, hold: HoldScreen, confirmSale: ConfirmSale, chat: ChatThread, orderDetail: OrderDetail, storeOrder: OrderDetail,
  store: StorePage, review: ReviewPay,
  postEdit: PostEdit, posts: MyPosts, myPost: MyPost, whoBought: WhoBought, soldPrice: SoldPrice, sold: Sold, sales: Sales, reviewClaim: ReviewClaim, balance: Balance,
  dashboard: Dashboard, storeOrders: StoreOrders, menu: Menu, productEdit: ProductEdit,
  overview: AdminOverview, adminStores: AdminStores, adminPosts: AdminPosts,
  notices: Notices,
};

export type TabDef = { id: string; title: L10n; icon: IconName; plus?: string };

const me: TabDef = { id: 'me', title: { en: 'Me', ar: 'حسابي' }, icon: 'user' };
const chats: TabDef = { id: 'chats', title: { en: 'Chats', ar: 'المحادثات' }, icon: 'chat' };

export const TABS: Record<Role, TabDef[]> = {
  buyer: [
    { id: 'home', title: { en: 'Home', ar: 'الرئيسية' }, icon: 'home' },
    chats,
    { id: 'sell', title: { en: 'Sell', ar: 'بيع' }, icon: 'plus', plus: 'postEdit' },
    { id: 'orders', title: { en: 'Orders', ar: 'طلباتي' }, icon: 'receipt' },
    me,
  ],
  seller: [
    { id: 'posts', title: { en: 'My posts', ar: 'إعلاناتي' }, icon: 'grid' },
    chats,
    { id: 'sell', title: { en: 'Sell', ar: 'بيع' }, icon: 'plus', plus: 'postEdit' },
    { id: 'sales', title: { en: 'Sales', ar: 'المبيعات' }, icon: 'chart' },
    me,
  ],
  store: [
    { id: 'dashboard', title: { en: 'Dashboard', ar: 'اللوحة' }, icon: 'store' },
    { id: 'storeOrders', title: { en: 'Orders', ar: 'الطلبات' }, icon: 'receipt' },
    { id: 'add', title: { en: 'Add', ar: 'إضافة' }, icon: 'plus', plus: 'productEdit' },
    { id: 'menu', title: { en: 'Menu', ar: 'القائمة' }, icon: 'list' },
    me,
  ],
  admin: [
    { id: 'overview', title: { en: 'Overview', ar: 'نظرة عامة' }, icon: 'chart' },
    { id: 'adminStores', title: { en: 'Stores', ar: 'المتاجر' }, icon: 'store' },
    { id: 'adminPosts', title: { en: 'Posts', ar: 'الإعلانات' }, icon: 'flag' },
    me,
  ],
};
