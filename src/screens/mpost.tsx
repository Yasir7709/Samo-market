/**
 * Fast posting: photos, title, price, category (suggested from the title), condition (with "What is wrong with it?"
 * for the last two), area, Post. Description and "Leaving soon" are optional. No phone numbers, emails or links
 * (contact is through the app chat only). An unfinished post is kept as a draft. After posting: "Share to WhatsApp" (text only).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { SHARE_BASE_URL } from '../config/server';
import { hasContactInfo } from '../data/contact';
import { catList, catOf, condOf, CONDITIONS2, marketRepo, suggestCategory } from '../data/market';
import { repo, useDB } from '../data/repo';
import { isServer } from '../data/mode';
import { publishPost, savePostEdit } from '../data/server/actions';
import { maybeAskPush } from '../core/push';
import { POST_LIMITS, Problem, problemKey } from '../data/errors';
import { hasOffensive } from '../data/offensive';
import { uuid } from '../data/core';
import type { AreaId, Condition, Item } from '../data/types';
import { areaName, cleanPriceInput, parsePrice } from '../i18n';
import { C } from '../theme';
import { Btn, Chip, ChipRow, Field, Header, Notice, Screen, SelectField, SwitchRow, T } from '../ui/kit';
import { PhotoGrid } from '../ui/photos';
import { titleOf } from './seller';
import type { ScreenProps } from './registry';
import { AreaSheet, PhotoSheet } from './shared';

/** The text shared for a post: title, price and area, then the link on its own line (only when SHARE_BASE_URL is set).
 *  Never a name, phone number or email, and never the photo. */
export function shareText(it: Item, lang: 'en' | 'ar', money: (n: number) => string) {
  const title = (it.title[lang] ?? it.title.en ?? it.title.ar ?? '').trim();
  const lines = [title, money(it.price), areaName(it.area, lang)];
  const base = SHARE_BASE_URL.trim().replace(/\/+$/, '');
  if (base && /^https:\/\/[^\s/]+\.[^\s]+$/.test(base)) lines.push(`${base}/p/${it.id}`);
  return lines.filter(Boolean).join('\n');
}
/** Share to WhatsApp: text only (WhatsApp is one tap in the share sheet). */
export async function sharePost(it: Item, L: ReturnType<typeof useL>) {
  const message = shareText(it, L.lang, L.m);
  try {
    if (Platform.OS === 'web') {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
      return;
    }
    await Share.share({ message });
  } catch {
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`).catch(() => {});
  }
}

export function PostEdit2({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const editing = params.itemId ? db.items.find((x) => x.id === params.itemId) : undefined;
  const draft = !editing ? db.drafts?.[me] : undefined;
  const [photos, setPhotos] = useState<string[]>(editing?.photos ?? draft?.photos ?? []);
  const [title, setTitle] = useState(editing ? titleOf(editing.title, editing.title.orig) : draft?.title ?? '');
  const [price, setPrice] = useState(editing ? String(editing.price) : draft?.price ?? '');
  const [cat, setCat] = useState<string>(editing?.category ?? draft?.category ?? '');
  const [catTouched, setCatTouched] = useState(!!editing || !!draft?.category);
  const [cond, setCond] = useState<Condition | ''>(editing?.condition ?? draft?.condition ?? '');
  const [issue, setIssue] = useState(editing?.issue ?? draft?.issue ?? '');
  const [desc, setDesc] = useState(editing ? titleOf(editing.description, editing.description.orig).trim() : draft?.description ?? '');
  const [area, setArea] = useState<AreaId>(editing?.area ?? draft?.area ?? app.session.area);
  const [leaving, setLeaving] = useState(editing?.leavingSoon ?? draft?.leavingSoon ?? false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [areaOpen, setAreaOpen] = useState(false);
  const [tried, setTried] = useState(false);
  // Server: photos upload first (with progress); the post is published only when every photo is up.
  const [prog, setProg] = useState<{ d: number; n: number } | null>(null);
  // Why the server said no, in plain words (null = nothing to show). What was typed always stays.
  const [failed, setFailed] = useState<string | null>(null);
  const [serverErr, setServerErr] = useState<{ k: string; text: string } | null>(null);
  // The same post id for every try: a second try never makes a second post.
  const postId = useRef(uuid());
  const scroll = useRef<ScrollView>(null);
  const ys = useRef<Record<string, number>>({});
  const at = (k: string) => ({ onLayout: (e: any) => { ys.current[k] = e.nativeEvent.layout.y; } });
  const posted = useRef(false);
  // Suggest a category from the title (the user can change it).
  const suggested = suggestCategory(title);
  useEffect(() => {
    if (!catTouched && suggested) setCat(suggested);
  }, [suggested]);
  // Keep an unfinished post as a draft when leaving the page.
  const snapshot = () => ({ title, price, category: cat || undefined, condition: cond || undefined, issue, description: desc, area, leavingSoon: leaving, photos, at: 0 });
  const live = useRef(snapshot);
  live.current = snapshot;
  useEffect(() => () => {
    if (editing || posted.current) return;
    const d = live.current();
    if (d.title.trim() || d.photos.length || d.price) marketRepo.saveDraft(me, d);
  }, []);
  // The text as it was when editing started (a new post: everything counts as new).
  const startText = useRef({ title, desc, issue });
  const isNew = (v: string, k: 'title' | 'desc' | 'issue') => !editing || v.trim() !== startText.current[k].trim();
  const p = parsePrice(price);
  const needsIssue = !!cond && !!condOf(cond).needsIssue;
  // The same limits as supabase/setup.sql (checked here first, for new posts and editing; photos upload only when all is right).
  const tl = title.trim().length;
  const priceOk = price.trim() !== '' && Number.isFinite(p) && p >= 0 && p <= POST_LIMITS.priceMax;
  const errs = {
    photo: photos.length < 1 || photos.length > POST_LIMITS.photosMax ? L.t('vPhotos') : '',
    title: tl < POST_LIMITS.titleMin ? L.t('vTitleShort') : tl > POST_LIMITS.titleMax ? L.t('vTitleLong') : serverErr?.k === 'title' ? serverErr.text : '',
    price: !priceOk ? L.t('vPrice') : serverErr?.k === 'price' ? serverErr.text : '',
    cat: !cat ? L.t('mNeedCategory') : '',
    cond: !cond ? L.t('mCondition') : '',
    issue: needsIssue && (issue.trim().length < POST_LIMITS.issueMin || issue.trim().length > POST_LIMITS.issueMax) ? L.t('vIssue') : serverErr?.k === 'issue' ? serverErr.text : '',
    area: !area ? L.t('vArea') : '',
    desc: desc.trim().length > POST_LIMITS.descMax ? L.t('vDescLong') : serverErr?.k === 'description' ? serverErr.text : '',
    // For your privacy, contact is through the app chat only (checked on the server too). When editing, only text that
    // really changed is checked, so changing the price of an older post always works (the same rule as setup.sql).
    contact: (isNew(title, 'title') && hasContactInfo(title)) || (isNew(desc, 'desc') && hasContactInfo(desc)) || (needsIssue && isNew(issue, 'issue') && hasContactInfo(issue)) || serverErr?.k === 'contact_info' ? L.t('pNoContact')
      : (isNew(title, 'title') && hasOffensive(title)) || (isNew(desc, 'desc') && hasOffensive(desc)) || (needsIssue && isNew(issue, 'issue') && hasOffensive(issue)) || serverErr?.k === 'offensive' ? L.t('wOffensive') : '',
  };
  const ok = !Object.values(errs).some(Boolean);
  // One tap posts once (a second tap while it is being sent does nothing).
  const sendingRef = useRef(false);
  const submit = async () => {
    if (sendingRef.current) return;
    setTried(true);
    if (!ok) {
      // The message is shown in brown under the field; the page scrolls to the first one.
      const first = (Object.keys(errs) as (keyof typeof errs)[]).find((k) => errs[k]);
      const key = first === 'contact' ? 'desc' : first;
      if (key && ys.current[key] !== undefined) scroll.current?.scrollTo({ y: Math.max(0, ys.current[key] - 24), animated: true });
      return;
    }
    sendingRef.current = true;
    try { await submitNow(); } finally { sendingRef.current = false; }
  };
  const submitNow = async () => {
    const f = { title: title.trim(), price: p, condition: cond as Condition, category: cat, description: desc.trim(), area, leavingSoon: leaving, photos, issue: needsIssue ? issue.trim() : undefined };
    posted.current = true;
    let id: string | null = null;
    if (isServer()) {
      setFailed(null);
      setServerErr(null);
      setProg({ d: 0, n: photos.length });
      const onProgress = (d: number, n: number) => setProg({ d, n });
      const r = editing ? await savePostEdit(editing.id, f, onProgress) : await publishPost(me, f, onProgress, postId.current);
      setProg(null);
      if (!r.ok) {
        posted.current = false;
        const kind = (r as any).kind as Problem;
        const code = (r as any).code as string | undefined;
        // A field the server refused: the message goes under that field.
        if (kind === 'title' || kind === 'price' || kind === 'issue' || kind === 'description' || kind === 'contact_info' || kind === 'offensive') {
          setServerErr({ k: kind, text: L.t(problemKey(kind) as any) });
          const y = ys.current[kind === 'contact_info' || kind === 'offensive' || kind === 'description' ? 'desc' : kind];
          if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
          return;
        }
        const meU = repo.user(me);
        const k2 = kind === 'profile' && meU?.suspended ? 'suspended' : kind;
        setFailed(k2 === 'other' ? L.t('eOtherCode', { c: code ?? 'E0' }) : L.t(problemKey(k2) as any));
        scroll.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (editing) {
        if (params.askReview && editing.hidden) { marketRepo.requestReview(editing.id); app.toast(L.t('hReviewAsked')); } else app.toast(L.t('savedChanges'));
        return app.pop();
      }
      id = (r as { id: string }).id;
    } else {
      if (editing) {
        repo.editItem(editing.id, f);
        if (params.askReview && editing.hidden) { marketRepo.requestReview(editing.id); app.toast(L.t('hReviewAsked')); } else app.toast(L.t('savedChanges'));
        return app.pop();
      }
      id = repo.postItem(me, f);
    }
    marketRepo.clearDraft(me);
    if (!id) return;
    // The full post, as buyers see it ("Your post is live"); Back and Done open My posts, never the form again.
    app.resetTo('myPosts', { name: 'myPost', params: { itemId: id, justPosted: '1' } });
    const it = repo.get().items.find((x) => x.id === id);
    if (it && (await app.confirm({ title: L.t('mPostedShare'), yes: L.t('mShareWhatsApp'), no: L.t('mDone') }))) sharePost(it, L);
    // Push (only when turned on): asked once, after the first post.
    maybeAskPush(() => app.push('pushAsk'));
  };
  const err = (k: keyof typeof errs) => (tried && errs[k] ? <T size={13} w="s" color={C.brown} style={{ marginTop: 4 }}>{errs[k]}</T> : null);
  return (
    <Screen header={<Header title={editing ? L.t('editItem') : L.t('mPostTitle')} right={!editing ? <Btn small v="ghost" title={L.t('mSaveDraft')} onPress={() => { marketRepo.saveDraft(me, snapshot()); app.toast(L.t('mDraftSaved')); }} /> : undefined} />} footer={prog ? (
      <View style={{ gap: 8 }}>
        <T size={14} w="s" center>{prog.n && prog.d < prog.n ? L.t('sUploading', { d: Math.min(prog.d + 1, prog.n), n: prog.n }) : L.t('sPublishing')}</T>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: C.tab, overflow: 'hidden' }}>
          <View style={{ height: 8, width: `${prog.n ? Math.round(((prog.d + 0.5) / (prog.n + 1)) * 100) : 90}%`, backgroundColor: C.btn }} />
        </View>
      </View>
    ) : <Btn title={failed ? L.t('sTryAgain') : editing ? L.t('saveChanges') : L.t('mPost')} onPress={submit} />} refScroll={scroll}>
      {failed ? <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginBottom: 12 }}><T size={14} w="s" color={C.brown}>{failed}</T></View> : null}
      {draft ? (
        <Notice style={{ marginBottom: 12 }} text={L.t('mDraftKept')}>
          <Pressable onPress={() => { marketRepo.clearDraft(me); setPhotos([]); setTitle(''); setPrice(''); setCat(''); setCond(''); setIssue(''); setDesc(''); setLeaving(false); }} hitSlop={8}>
            <T size={13} w="b" color={C.primary} style={{ marginTop: 4 }}>{L.t('mDiscard')}</T>
          </Pressable>
        </Notice>
      ) : null}
      <View {...at('photo')}><PhotoGrid pics={photos} onChange={setPhotos} max={6} onAdd={() => setPhotoOpen(true)} /></View>
      {err('photo')}
      <View {...at('title')}><Field style={{ marginTop: 14 }} label={L.t('mTitle')} value={title} onChangeText={(t) => { setTitle(t); if (serverErr?.k === 'title' || serverErr?.k === 'contact_info') setServerErr(null); }} placeholder={L.t('titlePh')} maxLength={POST_LIMITS.titleMax} /></View>
      {err('title')}
      <View {...at('price')}><Field style={{ marginTop: 12 }} label={L.t('mPrice')} value={price} onChangeText={(s) => { setPrice(cleanPriceInput(s)); if (serverErr?.k === 'price') setServerErr(null); }} keyboardType="decimal-pad" placeholder="0" dir="ltr" suffix={L.t('riyals')} /></View>
      {err('price')}
      <View {...at('cat')} style={{ flexDirection: L.row, alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 6 }}>
        <T size={15} w="s">{L.t('mCategory')}</T>
        {suggested && !catTouched && cat === suggested ? <T size={12} color={C.primary}>{`· ${L.t('mSuggested')}`}</T> : null}
      </View>
      <ChipRow>
        {catList(db).filter((c) => !c.hidden).map((c) => <Chip key={c.id} title={`${c.emoji} ${L.tr(c.name)}`} selected={cat === c.id} onPress={() => { setCat(c.id); setCatTouched(true); }} />)}
      </ChipRow>
      {err('cat')}
      <View {...at('cond')}><T size={15} w="s" style={{ marginTop: 14, marginBottom: 6 }}>{L.t('mCondition')}</T></View>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {CONDITIONS2.map((c) => (
          <Pressable key={c.id} onPress={() => setCond(c.id)} style={{ width: '48.5%', minHeight: 58, borderRadius: 12, borderWidth: cond === c.id ? 2 : 1, borderColor: cond === c.id ? C.primary : C.border, backgroundColor: cond === c.id ? C.selBg : C.card, padding: 8, justifyContent: 'center' }}>
            <T size={14} w="b" color={c.needsIssue ? C.brown : C.ink}>{L.tr(c.name)}</T>
            <T size={12} color={C.sub} lh={16}>{L.tr(c.sub)}</T>
          </Pressable>
        ))}
      </View>
      {err('cond')}
      {needsIssue ? (
        <>
          <View {...at('issue')}><Field style={{ marginTop: 10 }} label={L.t('mWhatWrong')} value={issue} onChangeText={(t) => { setIssue(t); if (serverErr?.k === 'issue') setServerErr(null); }} maxLength={POST_LIMITS.issueMax} /></View>
          {err('issue')}
        </>
      ) : null}
      <View {...at('area')} style={{ marginTop: 14 }}><SelectField label={L.t('pickupArea')} value={area ? areaName(area, L.lang) : ''} onPress={() => setAreaOpen(true)} /></View>
      {err('area')}
      <View {...at('desc')}><Field style={{ marginTop: 14 }} label={L.t('mDescOptional')} value={desc} onChangeText={(t) => { setDesc(t); if (serverErr?.k === 'description' || serverErr?.k === 'contact_info') setServerErr(null); }} placeholder={L.t('descPh')} multiline maxLength={POST_LIMITS.descMax} /></View>
      {err('desc')}
      <View style={{ marginTop: 10 }}><SwitchRow title={L.t('leavingSwitch')} sub={L.t('leavingSwitchSub')} on={leaving} onChange={setLeaving} /></View>
      {tried && errs.contact ? null : <T size={13} color={C.sub} style={{ marginTop: 6 }}>{L.t('pNoContact')}</T>}
      {err('contact')}
      {editing ? (
        // Remove post is here, at the bottom of the Edit page (with a confirmation).
        <Btn v="ghost" style={{ marginTop: 24 }} title={L.t('pRemovePost')} onPress={async () => {
          if (!(await app.confirm({ title: L.t('removePostQ'), text: L.t('removePostText'), yes: L.t('yesRemove'), danger: true }))) return;
          posted.current = true;
          repo.removeItem(editing.id);
          app.resetTo('myPosts');
          app.toast(L.t('postRemoved'));
        }} />
      ) : null}
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setPhotos((old) => [...old, ...ps].slice(0, 6))} max={6 - photos.length} />
      <AreaSheet visible={areaOpen} value={area} onPick={setArea} onClose={() => setAreaOpen(false)} />
    </Screen>
  );
}
