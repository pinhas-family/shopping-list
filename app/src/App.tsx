import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  EmailAuthProvider, confirmPasswordReset, onAuthStateChanged,
  reauthenticateWithCredential, sendPasswordResetEmail,
  signInWithCustomToken, signInWithEmailAndPassword, signOut, updatePassword,
  updateProfile, verifyBeforeUpdateEmail,
  verifyPasswordResetCode, type User,
} from 'firebase/auth'
import {
  collection, collectionGroup, deleteField, doc, getDoc, getDocs, getDocsFromCache, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type CollectionReference,
} from 'firebase/firestore'
import { WORKER_URL, auth, db } from './shared/firebase'
import {
  MAIN_LIST, authErrorMessage, canDeleteItem, guessCat,
  cleanDisplayName, displayUsername, isLegacyFamily, itemCategory, itemName, itemsForList, listName,
  resolveDisplayName, resolveLoginEmail,
  pendingInvites, pickHousehold, purchasesForList,
  type Invite, type Membership, type Purchase, type ShopItem, type ShopList,
} from './shared/model'
import { PRESENCE_HEARTBEAT_MS, recordPresence } from './features/household-management/presence'
import { Combo } from './shared/ui/combo'
import {
  learningDelta, mergeLearnedPhrases, planTypedAdd, qtyLabel,
  sanitizeLearnedPhrases, shouldVerifyVoiceItems,
  splitVoiceText, type VoiceItem,
} from './features/add-items/voice-split'
import {
  applyThemeSettings, cloudThemeSettings, hasUserThemeSettings,
  loadLastThemeSettings, loadUserThemeSettings,
  presetThemeSettings, resetUserThemeSettings, sameThemeSettings,
  saveUserThemeSettings,
  type ThemeSettings,
} from './features/personal-area/theme'
import {
  addResultMessage, nextQty, planDuplicateMerge, type MergePlan,
} from './features/add-items/duplicate-merge'
import { summarizeItemPurchases } from './features/item-card/item-card'
import { historySuggestions, type HistorySuggestion } from './features/history-suggestions/history-suggestions'
import { DEFAULT_CATEGORY_FILTERS, filterSearchView, sortItemsByDue } from './features/filter-search/filter-search'
import type { FeatureRequest, FeatureRequestStatus } from './features/feature-requests/feature-requests'
import { SYNC_SNAPSHOT_OPTIONS, notePendingWrite } from './features/offline-sync/offline-sync'
import { Toast } from './shared/ui/toast'
import { AppHeader, PersonalButton } from './features/app-shell/app-header'
import { ChoosePasswordDialog, LoginScreen, ResetPasswordScreen } from './features/auth/auth-screens'
import { FAKE_USERNAME_RESET_MSG, forgotPasswordPlan } from './features/auth/forgot-password'
import { offerPasswordToBrowser } from './features/auth/password-manager'
import { todayString } from './shared/date'
import { ItemRow } from './features/item-actions/item-row'
import { InvitesCard } from './features/household-management/invites-card'
import { ListRow, itemCountLabel, listMeta, sortedActiveArchivedLists } from './features/lists/list-row'
import { AddForm } from './features/add-items/add-form'
import { ActionsMenu } from './features/app-shell/actions-menu'
import { scheduleDeferred } from './features/app-shell/loading'
import { FilterSearchBar } from './features/filter-search/filter-search-ui'
import {
  CopyPurchaseDialog, DisplayNameDialog, FeatureRequestsDialog, FilterDialog,
  FinishPurchaseDialog, InstallDialog, ItemCardDialog, ListsDialog, Management,
  NewListDialog, PersonalDialog, PurchaseHistorySection, RecoveryEmailDialog,
  RemovedItemsSection, RenameListDialog, SelfPasswordDialog, ThemeDialog,
  VerifyDialog,
} from './features/app-shell/lazy-dialogs'
import type { Ctx, HouseholdMember, Mode, Phase, Screen, VerifyState } from './features/app-shell/app-types'
import { speechCtor, type RecognitionLike } from './features/add-items/speech'
import {
  normalizePurchase, purchaseItems, purchaseSnapshotFields, restoredItemData,
} from './features/purchases/purchase-snapshot'

const MAX_ADD = 100

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [householdName, setHouseholdName] = useState('')
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(null)
  const [isManager, setIsManager] = useState(false)
  const [householdRole, setHouseholdRole] = useState('')
  const isHouseholdManager = householdRole === 'owner'
  const canManage = isManager || isHouseholdManager
  const manageLabel = isManager ? 'ניהול משקי בית' : 'משק הבית שלי'
  const canDeleteAsManager = isManager || isHouseholdManager
  const [lists, setLists] = useState<ShopList[]>([])
  const [items, setItems] = useState<ShopItem[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [invitesLoadFailed, setInvitesLoadFailed] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [sortByDate, setSortByDate] = useState(true)
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  const [pendingWrites, setPendingWrites] = useState(false)
  const [justSynced, setJustSynced] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null)
  const [showInstall, setShowInstall] = useState(false)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [copyTarget, setCopyTarget] = useState<Purchase | null>(null)
  const [newListName, setNewListName] = useState('')
  const [renameTarget, setRenameTarget] = useState<ShopList | null>(null)
  const [renameText, setRenameText] = useState('')
  const [armedClear, setArmedClear] = useState(false)
  const [showSelfPw, setShowSelfPw] = useState(false)
  const [showChoosePw, setShowChoosePw] = useState(false)
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [pwAgain, setPwAgain] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [learnedPhrases, setLearnedPhrases] = useState<string[]>([])
  const [curList, setCurList] = useState(MAIN_LIST)
  const [screen, setScreen] = useState<Screen>('list')
  const [error, setError] = useState('')
  // Login-code link from WhatsApp prefills username and opens code mode.
  const [loginParams] = useState(() => {
    try { return new URLSearchParams(window.location.search) } catch { return new URLSearchParams() }
  })
  const [loginMode, setLoginMode] = useState<'password' | 'code'>(
    loginParams.get('login') === 'code' ? 'code' : 'password')
  const [username, setUsername] = useState(loginParams.get('u') || '')
  // Prefilled one-time code from the private WhatsApp link (?c=12345678).
  const [loginCode, setLoginCode] = useState(() => {
    const c = (loginParams.get('c') || '').replace(/\s/g, '')
    return /^\d{8}$/.test(c) ? c : ''
  })
  const codePrefilled = useRef(Boolean(loginCode))
  const [profiles, setProfiles] = useState<Record<string, string>>({})
  const [householdMembers, setHouseholdMembers] = useState<HouseholdMember[]>([])
  const [myDisplayName, setMyDisplayName] = useState('')
  const [showPersonal, setShowPersonal] = useState(false)
  const [showRecoveryEmail, setShowRecoveryEmail] = useState(false)
  const [recoveryEmailText, setRecoveryEmailText] = useState('')
  const [recoveryEmailBusy, setRecoveryEmailBusy] = useState(false)
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(
    () => loadLastThemeSettings())
  const [showTheme, setShowTheme] = useState(false)
  const [themeDraft, setThemeDraft] = useState<ThemeSettings>(
    () => loadLastThemeSettings())
  const [showName, setShowName] = useState(false)
  const [nameText, setNameText] = useState('')
  const [nameBusy, setNameBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  // Add form (typed), identical fields to the live app.
  const [newText, setNewText] = useState('')
  const [newDue, setNewDue] = useState('')
  const [newCat, setNewCat] = useState('אחר')
  const [catManual, setCatManual] = useState(false)
  const [verify, setVerify] = useState<VerifyState | null>(null)
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null)
  const [listening, setListening] = useState(false)
  const [deleteCountdowns, setDeleteCountdowns] = useState<Record<string, number>>({})
  const [cardItemId, setCardItemId] = useState<string | null>(null)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [categoryFilters, setCategoryFilters] = useState<string[]>(DEFAULT_CATEGORY_FILTERS)
  const [addedByFilters, setAddedByFilters] = useState<string[]>([])
  const [showFilter, setShowFilter] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [searchText, setSearchText] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [featureRequests, setFeatureRequests] = useState<FeatureRequest[]>([])
  const [showFeatureRequests, setShowFeatureRequests] = useState(false)
  const [showNewList, setShowNewList] = useState(false)
  const [pendingList, setPendingList] = useState('')
  const [loginMsg, setLoginMsg] = useState('')
  const [resetCode] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      return q.get('mode') === 'resetPassword' ? (q.get('oobCode') || '') : ''
    } catch { return '' }
  })
  const [resetActive, setResetActive] = useState(Boolean(resetCode))
  const [resetAccount, setResetAccount] = useState('')
  const [resetMsg, setResetMsg] = useState('')
  const [resetPw1, setResetPw1] = useState('')
  const [resetPw2, setResetPw2] = useState('')
  const [showResetPw, setShowResetPw] = useState(false)
  const [showSelfPwFields, setShowSelfPwFields] = useState(false)

  // Remove the prefilled code from the address bar/history right away.
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has('c')) {
        url.searchParams.delete('c')
        window.history.replaceState(null, '', url.pathname + url.search + url.hash)
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Theme: users/{uid}.themeSettings in Firestore is the source of truth,
  // so the website and installed PWA (separate localStorage) share the
  // signed-in user's choice. localStorage is only that user's cache for
  // instant/offline startup. The theme screen edits a draft only; cancel
  // leaves these settings alone.
  const showThemeRef = useRef(false)
  useEffect(() => { showThemeRef.current = showTheme }, [showTheme])
  useEffect(() => { applyThemeSettings(themeSettings) }, [themeSettings])
  useEffect(() => {
    if (!user) return
    const uid = user.uid
    const cached = loadUserThemeSettings(uid)
    const hadCachedChoice = hasUserThemeSettings(uid)
    setThemeSettings(cached)
    if (!showThemeRef.current) setThemeDraft({ ...cached })
    let migrationStarted = false
    const ref = doc(db, 'users', uid)
    const unsub = onSnapshot(ref, (snap) => {
      const cloud = cloudThemeSettings(snap.exists() ? snap.data() : null)
      if (cloud) {
        saveUserThemeSettings(uid, cloud)
        setThemeSettings((current) => sameThemeSettings(current, cloud)
          ? current : cloud)
        if (!showThemeRef.current) setThemeDraft({ ...cloud })
        return
      }
      // Migrate an existing website-only choice once, without overwriting
      // a newer choice another device may have just saved.
      if (!hadCachedChoice || migrationStarted) return
      migrationStarted = true
      void runTransaction(db, async (tx) => {
        const current = await tx.get(ref)
        if (cloudThemeSettings(current.exists() ? current.data() : null)) return
        tx.set(ref, {
          themeSettings: cached, themeUpdatedAt: serverTimestamp(),
        }, { merge: true })
      }).catch(() => { /* cache still works; next sign-in retries */ })
    }, () => { /* offline/permission error: keep this user's cache */ })
    return () => { try { unsub() } catch { /* ignore */ } }
  }, [user?.uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const persistThemeSettings = (settings: ThemeSettings) => {
    if (!user) return
    saveUserThemeSettings(user.uid, settings)
    void setDoc(doc(db, 'users', user.uid), {
      themeSettings: settings, themeUpdatedAt: serverTimestamp(),
    }, { merge: true }).catch(() => {
      showToast('הערכה נשמרה במכשיר, אבל לא בענן')
    })
  }
  const openThemeScreen = () => {
    setThemeDraft({ ...themeSettings })
    setShowPersonal(false)
    setShowTheme(true)
  }
  const saveThemeScreen = () => {
    setThemeSettings({ ...themeDraft })
    persistThemeSettings(themeDraft)
    setShowTheme(false)
    setToast({ msg: 'ערכת הנושא נשמרה' })
  }
  // Reset (Ehud, 2026-12-25): one clear button back to the regular blue,
  // applied and saved immediately, no extra save step.
  const resetThemeScreen = () => {
    const settings = user
      ? resetUserThemeSettings(user.uid)
      : presetThemeSettings('blue')
    setThemeSettings(settings)
    setThemeDraft({ ...settings })
    persistThemeSettings(settings)
    setShowTheme(false)
    setToast({ msg: 'חזרת לכחול הרגיל' })
  }
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const deleteTimers = useRef<Record<string, ReturnType<typeof setInterval>>>({})
  const inputRef = useRef<HTMLInputElement>(null)
  const recognition = useRef<{ rec: RecognitionLike; text: string; failed: boolean } | null>(null)

  const effectiveList = (lists.some((l) => l.id === curList) || curList === pendingList)
    ? curList
    : MAIN_LIST
  const listItems = useMemo(() => itemsForList(items, effectiveList), [items, effectiveList])
  const openCount = listItems.filter((i) => !i.done).length
  const doneItems = listItems.filter((i) => i.done)
  const trashItems = items.filter((i) => i.deleted && (i.listId || MAIN_LIST) === effectiveList)
    .slice().sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
  const history = purchasesForList(purchases, effectiveList)
  // Suggestions use only purchases already loaded for this household.
  // They reset with purchases/newText when the signed-in user changes.
  const suggestions = useMemo(
    () => historySuggestions(purchases, newText),
    [purchases, newText],
  )
  const currentList = lists.find((l) => l.id === effectiveList)
  const archived = Boolean(currentList?.archived)
  const {
    addedByOptions, categoryOptions, effectiveAddedByFilters, filterActive,
    filteredDoneItems, filteredOpenItems, openCategories, searchQuery,
  } = filterSearchView({
    listItems, doneItems, householdMembers, user, mode, profiles,
    categoryFilters, addedByFilters, sortByDate, searchText,
  })
  const sortItems = (arr: ShopItem[]) => sortItemsByDue(arr, sortByDate)
  // Item card reads only this household's already-loaded purchases.
  const cardItem = cardItemId
    ? items.find((i) => i.id === cardItemId && !i.deleted) ?? null
    : null
  const cardSummary = useMemo(
    () => cardItem ? summarizeItemPurchases(cardItem, purchases) : null,
    [cardItem, purchases],
  )

  // Latest values for async finishes (verification dialog, dictation end),
  // so a duplicate added meanwhile still merges instead of duplicating.
  const latest = useRef({ items, user, householdId, mode, effectiveList, learnedPhrases })
  useEffect(() => {
    latest.current = { items, user, householdId, mode, effectiveList, learnedPhrases }
  })

  // Actions menu closes on outside click / Esc, like the live app.
  useEffect(() => {
    if (!actionsOpen) return
    const onClick = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.('.shop-actions')) closeActions()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeActions() }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionsOpen])

  useEffect(() => { if (showSearch) searchRef.current?.focus() }, [showSearch])
  // A search belongs to the list it was typed in.
  useEffect(() => { setSearchText('') }, [curList])

  // Esc closes the item card.
  useEffect(() => {
    if (!cardItemId) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCardItemId(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [cardItemId])

  // Esc closes the verification dialog without adding, like the live dialog.
  useEffect(() => {
    if (!verify) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setVerify(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [verify])

  useEffect(() => {
    const onOnline = () => { setOnline(true); void flushLearningQueue() }
    const onOffline = () => setOnline(false)
    const onInstall = (e: Event) => { e.preventDefault(); setInstallPrompt(e) }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('beforeinstallprompt', onInstall)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('beforeinstallprompt', onInstall)
    }
  }, [])

  useEffect(() => () => {
    clearTimeout(toastTimer.current)
    Object.values(deleteTimers.current).forEach(clearInterval)
    try { recognition.current?.rec.stop() } catch { /* ignore */ }
  }, [])

  function showToast(msg: string, undo?: () => void) {
    clearTimeout(toastTimer.current)
    setToast({ msg, undo })
    toastTimer.current = setTimeout(() => setToast(null), undo ? 10000 : 3000)
  }

  const pendingSources = useRef<Record<string, boolean>>({})
  function notePending(source: string, snap: { metadata?: { hasPendingWrites?: boolean } }) {
    const { pending, justSynced } = notePendingWrite(pendingSources.current, source, snap)
    setPendingWrites(pending)
    if (justSynced && navigator.onLine) {
      setJustSynced(true)
      setTimeout(() => setJustSynced(false), 3000)
    }
  }

  useEffect(() => {
    if (!resetCode) return
    verifyPasswordResetCode(auth, resetCode)
      .then((email) => setResetAccount(email))
      .catch(() => setResetMsg('הקישור פג או כבר נוצל. בקשו קישור חדש מהמנהל.'))
  }, [resetCode])

  // Presence (issue #11): heartbeat on my own member doc in my own
  // household only, so managers can see who is connected. Best effort.
  useEffect(() => {
    if (phase !== 'ready' || !online || mode !== 'household' || !user || !householdId) return
    const beat = () => { if (!document.hidden) void recordPresence(householdId, user.uid) }
    beat()
    const timer = setInterval(beat, PRESENCE_HEARTBEAT_MS)
    document.addEventListener('visibilitychange', beat)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', beat) }
  }, [phase, online, mode, user?.uid, householdId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase === 'ready' && online) void flushLearningQueue()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, online, householdId])

  // Old removed items are cleaned after 30 days, like the live app.
  const cleanedTrash = useRef(false)
  useEffect(() => {
    if (phase !== 'ready' || cleanedTrash.current || !items.length) return
    const ctx = ctxNow()
    if (!ctx) return
    const cut = Date.now() - 30 * 86400000
    const old = items.filter((i) => i.deleted && i.deletedAt && i.deletedAt < cut)
    // Permanent cleanup follows the same permission: mine, or a manager's
    // household-wide cleanup. Other people's old removed items stay until
    // their creator or a manager opens the app.
    const mine = old.filter((i) => canDeleteItem(i, ctx.uid, ctx.email, canDeleteAsManager))
    if (mine.length === old.length) cleanedTrash.current = true
    if (mine.length) {
      const batch = writeBatch(db)
      mine.slice(0, 400).forEach((i) => batch.delete(doc(itemsCol(ctx), i.id)))
      batch.commit().catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, items, canDeleteAsManager])

  useEffect(() => {
    let unsubs: (() => void)[] = []
    let run = 0
    const stop = () => { unsubs.forEach((u) => { try { u() } catch { /* ignore */ } }); unsubs = [] }

    const resolve = async (u: User | null) => {
      const myRun = ++run
      stop()
      Object.values(deleteTimers.current).forEach(clearInterval)
      deleteTimers.current = {}
      setDeleteCountdowns({})
      setUser(u)
      setLists([]); setItems([]); setPurchases([]); setInvites([]); setInvitesLoadFailed(false); setHouseholdName(''); setIsManager(false); setScreen('list')
      setHouseholdId(null); setHouseholdRole(''); setMode(null); setLearnedPhrases([]); setVerify(null)
      setProfiles({}); setHouseholdMembers([]); setMyDisplayName(u?.displayName || '')
      setCategoryFilters(DEFAULT_CATEGORY_FILTERS); setAddedByFilters([]); setShowFilter(false); setShowSearch(false); setSearchText('')
      setFeatureRequests([]); setShowFeatureRequests(false)
      setNewText(''); setNewDue(''); setNewCat('אחר'); setCatManual(false)
      if (!u) { setPhase('login'); return }
      setPhase('loading')

      // Management screens only for an active manager (own admins doc).
      // Live subscription (Ehud, 2026-12-25): a one-time read that failed
      // or raced sign-in made "ניהול משקי בית" vanish from ••• פעולות
      // נוספות; the subscription re-delivers as soon as it can read.
      unsubs.push(onSnapshot(doc(db, 'admins', u.uid),
        (a) => { if (myRun === run) setIsManager(Boolean(a.exists() && a.data().active === true)) },
        () => { /* not a manager / will retry */ }))

      // Pending invites run in parallel with household discovery
      // (issue #53); they only block the no-access screen, never the
      // list. A failed invite lookup must NOT look like "no invite": a
      // missing Firestore collection-group index once hid a real
      // pending invite behind the no-access screen (2026-12-27).
      const invitesPromise = (async () => {
        try {
          // Issue #104: invites are addressed by uid, so verifying a real
          // email (which changes the account email) cannot hide a new
          // invite. The email query stays for invites created before uid
          // was stored. Either query failing is reported, never hidden.
          const [byUid, byEmail] = await Promise.all([
            getDocs(query(collectionGroup(db, 'invites'), where('uid', '==', u.uid))),
            getDocs(query(collectionGroup(db, 'invites'),
              where('emailLower', '==', (u.email || '').toLowerCase()))),
          ])
          if (myRun === run) {
            const seen = new Set<string>()
            const docs = [...byUid.docs, ...byEmail.docs].filter((d) => {
              const key = d.ref.parent.parent!.id + '/' + d.id
              if (seen.has(key)) return false
              seen.add(key); return true
            })
            setInvitesLoadFailed(false)
            setInvites(pendingInvites(docs.map((d) => ({
              id: d.id, householdId: d.ref.parent.parent!.id, ...d.data(),
              expiresAtMs: d.data().expiresAt?.toMillis?.(),
            })), Date.now()))
          }
        } catch {
          if (myRun === run) { setInvites([]); setInvitesLoadFailed(true) }
        }
      })()

      // Household discovery: own memberships only. A manager who is not a
      // member of a household never queries its lists (privacy rule), and
      // therefore can never write to them either. Cache first (issue
      // #53): an active cached membership opens the list immediately
      // (rules still guard every read); an empty/failed cache falls
      // through to the server query and the direct checks below, so the
      // empty-cache legacy trap of 2026-12-27 cannot return.
      let memberships: Membership[] = []
      const membershipQuery = query(collectionGroup(db, 'members'), where('uid', '==', u.uid))
      const mapMemberships = (snap: { docs: { ref: { parent: { parent: { id: string } | null } }; data: () => Record<string, unknown> }[] }) =>
        snap.docs.map((d) => ({
          householdId: d.ref.parent.parent!.id,
          role: d.data().role as string, active: d.data().active as boolean,
        }))
      try {
        memberships = mapMemberships(await getDocsFromCache(membershipQuery))
      } catch { /* no cached membership; server query below */ }
      if (!memberships.some((m) => m.active && m.householdId)) {
        try {
          memberships = mapMemberships(await getDocs(membershipQuery))
        } catch { /* verified directly below */ }
      }
      // A failed OR empty membership query must not silently drop a
      // household member into legacy mode (Ehud, 2026-12-27: the trial
      // legacy list showed and "בקשת פיצ'ר" vanished, even after the
      // throw-only fix). Firestore can answer an empty result from its
      // local cache instead of throwing, so verify membership directly
      // in the stored household whenever no active membership was found.
      if (!memberships.some((m) => m.active && m.householdId)) {
        const stored = localStorage.getItem('household:' + u.uid)
        if (stored) {
          try {
            const mine = await getDoc(doc(db, 'households', stored, 'members', u.uid))
            if (mine.exists() && mine.data().active === true) {
              memberships = [{
                householdId: stored, role: mine.data().role, active: true,
              }]
            }
          } catch { /* fall through to legacy / no-access */ }
        }
      }
      // Last resort when nothing is stored on this device (installed app
      // and browser keep separate storage): a manager may list household
      // ids, then we check only their own member doc in each. A
      // non-manager's list query is denied by rules and we fall through.
      // This never reads another household's lists (privacy rule).
      if (!memberships.some((m) => m.active && m.householdId)) {
        try {
          const all = await getDocs(collection(db, 'households'))
          for (const hdoc of all.docs) {
            const mine = await getDoc(doc(db, 'households', hdoc.id, 'members', u.uid))
            if (mine.exists() && mine.data().active === true) {
              memberships = [{
                householdId: hdoc.id, role: mine.data().role, active: true,
              }]
              break
            }
          }
        } catch { /* fall through to legacy / no-access */ }
      }
      if (myRun !== run) return

      const picked = pickHousehold(memberships, localStorage.getItem('household:' + u.uid))
      const onErr = () => { if (myRun === run) setError('אין הרשאה או שגיאה בטעינה') }

      if (picked) {
        // Household name is cosmetic: fill it in when it arrives, never
        // block the list on it (issue #53).
        void getDoc(doc(db, 'households', picked.householdId))
          .then((h) => { if (myRun === run && h.exists()) setHouseholdName(h.data().name || '') })
          .catch(() => { /* name is cosmetic */ })
        localStorage.setItem('household:' + u.uid, picked.householdId)
        const hid = picked.householdId
        void ensureMainList({ uid: u.uid, email: u.email || '', hid, mode: 'household' })
        setHouseholdId(hid); setHouseholdRole(picked.role || 'member'); setMode('household')
        setCurList(localStorage.getItem(`curList:${u.uid}:${hid}`) || MAIN_LIST)
        unsubs.push(onSnapshot(
          query(collection(db, 'households', hid, 'lists'), orderBy('createdAt', 'asc')), SYNC_SNAPSHOT_OPTIONS,
          (snap) => { notePending('lists', snap); setLists(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ShopList))) }, onErr))
        unsubs.push(onSnapshot(
          query(collection(db, 'households', hid, 'items'), orderBy('createdAt', 'asc')), SYNC_SNAPSHOT_OPTIONS,
          (snap) => { notePending('items', snap); setItems(snap.docs.map((d) => ({ id: d.id, ...d.data(), pendingSync: Boolean(d.metadata?.hasPendingWrites) } as ShopItem))) }, onErr))
        // The list is ready as soon as lists/items listeners are on:
        // their first snapshot comes from the persistent cache. The
        // rest (purchases, feature requests, learning, display names)
        // fills in without blocking the UI (issue #53).
        setPhase('ready')
        unsubs.push(scheduleDeferred(() => {
          if (myRun !== run) return
          unsubs.push(onSnapshot(
            query(collection(db, 'households', hid, 'purchases'), orderBy('createdAt', 'asc')), SYNC_SNAPSHOT_OPTIONS,
            (snap) => { notePending('purchases', snap); setPurchases(snap.docs.map((d) => normalizePurchase({ id: d.id, ...d.data() } as Purchase))) }, onErr))
          // Feature-request discussion for THIS household only (issue
          // #4). A manager who is not a member never subscribes to it.
          unsubs.push(onSnapshot(
            query(collection(db, 'households', hid, 'featureRequests'),
              orderBy('createdAt', 'asc')),
            (snap) => {
              if (myRun === run) {
                setFeatureRequests(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FeatureRequest)).reverse())
              }
            }, () => { if (myRun === run) setFeatureRequests([]) }))
          // Cloud learning for THIS household only. A read failure just
          // leaves the dictionary working; it never blocks adds.
          unsubs.push(onSnapshot(
            doc(db, 'households', hid, 'settings', 'voiceLearning'),
            (snap) => setLearnedPhrases(
              snap.exists() ? sanitizeLearnedPhrases(snap.data().phrases) : []),
            () => setLearnedPhrases([])))
        }))
        // Display names of this household's people (who-added, people
        // list): cosmetic, loaded in parallel, never blocking ready.
        void (async () => { try {
          const [memSnap, mySnap] = await Promise.all([
            getDocs(collection(db, 'households', hid, 'members')),
            getDoc(doc(db, 'users', u.uid)),
          ])
          if (myRun === run) {
            const map: Record<string, string> = {}
            const members: HouseholdMember[] = []
            memSnap.docs.forEach((d) => {
              const data = d.data()
              const em = String(data.emailLower || data.email || '').toLowerCase()
              if (em && data.displayName) map[em] = String(data.displayName)
              if (data.active !== false) {
                members.push({
                  uid: String(data.uid || d.id || ''),
                  email: em,
                  displayName: String(data.displayName || ''),
                })
              }
            })
            const mine = mySnap.exists() ? String(mySnap.data().displayName || '') : ''
            if (mine && u.email) map[u.email.toLowerCase()] = mine
            setProfiles(map)
            setHouseholdMembers(members)
            if (mine) setMyDisplayName(mine)
          }
        } catch { /* display names are cosmetic */ } })()
        return
      }

      // Legacy fallback for the original household, identical to live app.
      // No cloud learning in legacy mode (learnedPhrases stays empty).
      if (isLegacyFamily(u.email)) {
        void ensureMainList({ uid: u.uid, email: u.email || '', hid: null, mode: 'legacy' })
        setHouseholdName('משפחת פנחס')
        setMode('legacy')
        setCurList(localStorage.getItem(`curList:${u.uid}:legacy`) || MAIN_LIST)
        unsubs.push(onSnapshot(
          query(collection(db, 'items'), orderBy('createdAt', 'asc')), SYNC_SNAPSHOT_OPTIONS,
          (snap) => {
            notePending('legacy', snap)
            const all = snap.docs.map((d) => ({ id: d.id, ...d.data(), pendingSync: Boolean(d.metadata?.hasPendingWrites) } as ShopItem & ShopList))
            setLists(all.filter((d) => d.kind === 'list'))
            setPurchases(all.filter((d) => d.kind === 'purchase').map((d) => normalizePurchase(d as unknown as Purchase)))
            setItems(all.filter((d) => d.kind !== 'list' && d.kind !== 'purchase'))
          }, onErr))
        setPhase('ready')
        return
      }

      await invitesPromise
      if (myRun !== run) return
      setPhase('no-access')
    }

    const unsubAuth = onAuthStateChanged(auth, (u) => { void resolve(u) })
    return () => { run++; stop(); unsubAuth() }
  }, [])

  async function login(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const loginEmail = resolveLoginEmail(username) || username.trim().toLowerCase()
      try {
        await signInWithEmailAndPassword(auth, loginEmail, password)
      } catch (firstErr) {
        // Username still works after a verified real email replaced the
        // internal account email: the Worker checks the password there.
        if (!loginEmail.endsWith('.shoppinglist')) throw firstErr
        const res = await fetch(WORKER_URL + '/login/password', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: loginEmail, password }),
        })
        const data = await res.json().catch(() => ({})) as { token?: string }
        if (!res.ok || !data.token) throw firstErr
        await signInWithCustomToken(auth, data.token)
      }
      void offerPasswordToBrowser(username, password)
      setPassword('')
    } catch (err) {
      setError(authErrorMessage((err as { code?: string }).code || ''))
    } finally { setBusy(false) }
  }

  // One-time code from a manager: no password, same existing account.
  // The Worker verifies the code and returns a Firebase custom token;
  // browserLocalPersistence keeps the phone signed in.
  const codeAttempt = useRef('')
  async function loginWithCode() {
    const email = resolveLoginEmail(username) || ''
    const code = loginCode.replace(/\s/g, '')
    if (!email || !/^\d{8}$/.test(code) || busy) return
    if (codeAttempt.current === email + ':' + code) return
    codeAttempt.current = email + ':' + code
    setBusy(true); setError('')
    try {
      const res = await fetch(WORKER_URL + '/login-code/redeem', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, code }),
      })
      const data = await res.json().catch(() => ({})) as { token?: string }
      if (!res.ok || !data.token) {
        setError('הקוד שגוי, פג או כבר נוצל. בקשו קוד חדש מהמנהל.')
        return
      }
      await signInWithCustomToken(auth, data.token)
      setLoginCode('')
      // Ask to choose a password now, so next time is username + password.
      setPwCurrent(''); setPwNew(''); setPwAgain('')
      setShowChoosePw(true)
      window.history.replaceState(null, '', window.location.pathname)
    } catch {
      setError('הכניסה בקוד נכשלה. בדקו חיבור ונסו שוב.')
    } finally { setBusy(false) }
  }

  // Auto-submit as soon as the 8-digit code is complete.
  useEffect(() => {
    if (phase === 'login' && loginMode === 'code' && !codePrefilled.current &&
        loginCode.replace(/\s/g, '').length === 8 && username.trim()) {
      void loginWithCode()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginCode, loginMode, phase])

  async function saveDisplayName(e: FormEvent) {
    e.preventDefault()
    const name = cleanDisplayName(nameText)
    if (!name || !user) { showToast('שם לא תקין (עד 30 תווים)'); return }
    setNameBusy(true)
    try {
      await updateProfile(user, { displayName: name })
      await setDoc(doc(db, 'users', user.uid), {
        displayName: name, emailLower: (user.email || '').toLowerCase(),
      }, { merge: true })
      // Best effort: also on the member row so household members see it.
      // Current rules let managers/owners update member rows; a regular
      // member needs the planned rules tweak (own displayName only).
      if (householdId) {
        await updateDoc(doc(db, 'households', householdId, 'members', user.uid),
          { displayName: name }).catch(() => {})
      }
      setMyDisplayName(name)
      if (user.email) {
        setProfiles((prev) => ({ ...prev, [user.email!.toLowerCase()]: name }))
      }
      setShowName(false)
      showToast('השם עודכן ל־' + name)
    } catch { showToast('שמירת השם נכשלה') }
    finally { setNameBusy(false) }
  }

  async function ensureMainList(ctx: Ctx) {
    try {
      const ref = doc(listsCol(ctx), MAIN_LIST)
      const snap = await getDoc(ref)
      if (!snap.exists()) {
        await setDoc(ref, ctx.mode === 'legacy'
          ? { kind: 'list', name: 'הרשימה הראשית', text: 'הרשימה הראשית', archived: false,
              createdBy: ctx.email, createdByUid: ctx.uid, createdAt: serverTimestamp() }
          : { name: 'הרשימה הראשית', archived: false,
              createdBy: ctx.email, createdByUid: ctx.uid, createdAt: serverTimestamp() })
      }
    } catch { /* list appears from the snapshot either way */ }
  }

  async function submitRecoveryEmail(e: FormEvent) {
    e.preventDefault()
    const realEmail = recoveryEmailText.trim().toLowerCase()
    if (!user || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(realEmail) ||
        realEmail.endsWith('.shoppinglist')) {
      showToast('הקלידו אימייל אמיתי תקין'); return
    }
    setRecoveryEmailBusy(true)
    try {
      const idToken = await user.getIdToken()
      const res = await fetch(WORKER_URL + '/recovery-email/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + idToken },
        body: JSON.stringify({ realEmail }),
      })
      if (!res.ok) throw new Error('register_failed')
      await verifyBeforeUpdateEmail(user, realEmail)
      setShowRecoveryEmail(false); setRecoveryEmailText('')
      showToast('נשלח קישור אימות לאימייל. אחרי האישור אפשר לאפס סיסמה לבד')
    } catch { showToast('שליחת האימות נכשלה. נסו שוב') }
    finally { setRecoveryEmailBusy(false) }
  }

  async function forgotPassword() {
    const plan = forgotPasswordPlan(username)
    if (plan.kind === 'invalid') {
      setLoginMsg('הקלידו שם כניסה או אימייל ואז לחצו שוב'); return
    }
    if (plan.kind === 'fake-username') {
      // If a verified real email exists, the Worker sends the reset
      // link there; otherwise the manager-code path in the message.
      const fakeEmail = resolveLoginEmail(username) || ''
      await fetch(WORKER_URL + '/forgot-password', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: fakeEmail }),
      }).catch(() => {})
      setLoginMsg(FAKE_USERNAME_RESET_MSG); return
    }
    try {
      await sendPasswordResetEmail(auth, plan.email)
      setLoginMsg('אם האימייל רשום, נשלח אליו קישור לאיפוס')
    } catch { setLoginMsg('השליחה נכשלה') }
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault()
    if (resetPw1.length < 6) { setResetMsg('הסיסמה קצרה מדי (לפחות 6 תווים).'); return }
    if (resetPw1 !== resetPw2) { setResetMsg('הסיסמאות אינן זהות.'); return }
    try {
      await confirmPasswordReset(auth, resetCode, resetPw1)
      void offerPasswordToBrowser(resetAccount, resetPw1)
      setResetMsg('הסיסמה הוחלפה. אפשר להיכנס לאפליקציה.')
      window.history.replaceState(null, '', window.location.pathname)
      setTimeout(() => setResetActive(false), 1200)
    } catch { setResetMsg('האיפוס נכשל. בקשו קישור חדש מהמנהל.') }
  }

  function ctxNow(): Ctx | null {
    const { user: u, householdId: hid, mode: m } = latest.current
    if (!u || !m) return null
    if (m === 'household' && !hid) return null
    return { uid: u.uid, email: u.email || '', hid, mode: m }
  }

  function itemsCol(ctx: Ctx): CollectionReference {
    return ctx.mode === 'household'
      ? collection(db, 'households', ctx.hid!, 'items')
      : collection(db, 'items')
  }

  function listsCol(ctx: Ctx): CollectionReference {
    return ctx.mode === 'household'
      ? collection(db, 'households', ctx.hid!, 'lists')
      : collection(db, 'items')
  }

  function purchasesCol(ctx: Ctx): CollectionReference {
    return ctx.mode === 'household'
      ? collection(db, 'households', ctx.hid!, 'purchases')
      : collection(db, 'items')
  }

  function selectList(id: string) {
    setCurList(id)
    const ctx = ctxNow()
    if (ctx) localStorage.setItem(`curList:${ctx.uid}:${ctx.hid || 'legacy'}`, id)
    setScreen('list')
  }

  function ctxStillCurrent(ctx: Ctx, listId: string): boolean {
    const l = latest.current
    return l.user?.uid === ctx.uid && l.householdId === ctx.hid &&
      l.mode === ctx.mode && l.effectiveList === listId
  }

  // Identical write to the live app: one batch; an open duplicate with the
  // same name, due date and category gains quantity instead of a new row.
  // Existing duplicate rows are never deleted or merged retroactively, and
  // who added the existing row is preserved (only qty is updated).
  function addItems(
    entries: VoiceItem[], due: string, manualCat: string | null,
    listId: string, ctx: Ctx,
  ): Promise<MergePlan> {
    const batch = writeBatch(db)
    const resolved = entries.map((entry) => ({
      text: entry.text, qty: entry.qty,
      due: due || '', cat: manualCat || guessCat(entry.text) || 'אחר',
    }))
    const existing = latest.current.items.map((i) => ({
      ...i, text: itemName(i), cat: itemCategory(i),
    }))
    const plan = planDuplicateMerge(existing, resolved, { listId })
    const col = itemsCol(ctx)
    plan.updates.forEach((u) => batch.update(doc(col, u.id), { qty: u.newQty }))
    plan.creates.forEach((entry) => {
      const data: Record<string, unknown> = {
        text: entry.text, done: false, due: entry.due, cat: entry.cat, listId,
        createdBy: ctx.email, createdByUid: ctx.uid, createdAt: serverTimestamp(),
      }
      if (typeof entry.qty === 'number' && entry.qty > 0 && entry.qty !== 1) data.qty = entry.qty
      batch.set(doc(col), data)
    })
    const commit = batch.commit()
    if (!navigator.onLine) {
      // Queued in persistent cache; do not wait for server ack to confirm.
      void commit.catch(() => showToast('הסנכרון נכשל. בדקו את הרשימה.'))
      return Promise.resolve(plan)
    }
    return commit.then(() => plan)
  }

  type LearningDelta = { add: string[]; remove: string[] }
  function queueLearning(hid: string, uid: string, delta: LearningDelta) {
    try {
      const key = `learningQueue:${uid}:${hid}`
      const old = JSON.parse(localStorage.getItem(key) || '{"add":[],"remove":[]}') as LearningDelta
      const add = [...new Set([...(old.add || []), ...delta.add])].filter((x) => !delta.remove.includes(x))
      const remove = [...new Set([...(old.remove || []), ...delta.remove])].filter((x) => !delta.add.includes(x))
      localStorage.setItem(key, JSON.stringify({ add, remove }))
    } catch { /* storage unavailable */ }
  }
  async function flushLearningQueue() {
    const ctx = ctxNow()
    if (!ctx || ctx.mode !== 'household' || !ctx.hid || !navigator.onLine) return
    const key = `learningQueue:${ctx.uid}:${ctx.hid}`
    let delta: LearningDelta
    try { delta = JSON.parse(localStorage.getItem(key) || 'null') } catch { return }
    if (!delta || (!delta.add?.length && !delta.remove?.length)) return
    const ref = doc(db, 'households', ctx.hid, 'settings', 'voiceLearning')
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref)
        const phrases = mergeLearnedPhrases(snap.exists() ? snap.data().phrases : [], delta)
        tx.set(ref, { phrases, version: 1, updatedByUid: ctx.uid, updatedAt: serverTimestamp() })
      })
      localStorage.removeItem(key)
    } catch { /* keep queued for next reconnect */ }
  }

  // Save confirmed corrections to this household's learning doc. Failure is
  // silent: items were already added, learning retries next time.
  async function saveVoiceLearning(state: VerifyState) {
    if (state.mode !== 'household' || !state.hid || !state.uid) return
    const l = latest.current
    if (l.user?.uid !== state.uid || l.householdId !== state.hid || l.mode !== 'household') return
    const delta = learningDelta(state.initial, state.items, state.learnedAtStart)
    if (!delta.add.length && !delta.remove.length) return
    if (!navigator.onLine) { queueLearning(state.hid, state.uid, delta); return }
    const ref = doc(db, 'households', state.hid, 'settings', 'voiceLearning')
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref)
        const existing = snap.exists() ? snap.data().phrases : []
        const phrases = mergeLearnedPhrases(existing, delta)
        tx.set(ref, { phrases, version: 1, updatedByUid: state.uid, updatedAt: serverTimestamp() })
      })
    } catch { queueLearning(state.hid, state.uid, delta) }
  }

  function openVerify(items: VoiceItem[], finish: (entries: VoiceItem[]) => void, title: string) {
    const ctx = ctxNow()
    if (!ctx) return
    setVerify({
      items: items.map((i) => ({ ...i })),
      initial: items.map((i) => ({ ...i })),
      finish, title, hid: ctx.hid, uid: ctx.uid, mode: ctx.mode,
      learnedAtStart: latest.current.learnedPhrases.slice(),
    })
  }

  function confirmVerify() {
    if (!verify || !verify.items.length) return
    const state = verify
    setVerify(null)
    state.finish(state.items)
    void saveVoiceLearning(state) // async, never blocks adding items
  }

  function submitTyped(e: FormEvent) {
    e.preventDefault()
    const ctx = ctxNow()
    if (!ctx) return
    const plan = planTypedAdd(newText, {
      due: newDue || '',
      manualCat: catManual ? newCat : null,
      learnedPhrases,
    })
    if (!plan.items.length) return
    if (plan.items.length > MAX_ADD) { showToast('אפשר להוסיף עד 100 פריטים בכל פעם'); return }
    const listId = effectiveList
    const finish = (entries: VoiceItem[]) => {
      if (!ctxStillCurrent(ctx, listId)) {
        showToast('הרשימה השתנתה. נסו שוב ברשימה הרצויה.')
        return
      }
      setCatManual(false); setNewCat('אחר'); setNewText(''); setNewDue('')
      addItems(entries, plan.due, plan.manualCat, listId, ctx)
        .then((result) => {
          const m = addResultMessage(result)
          if (m) showToast(m) // short notice only, no undo button
          else if (entries.length > 1) showToast(`נוספו ${entries.length} פריטים`)
        })
        .catch(() => showToast('ההוספה נכשלה'))
      inputRef.current?.focus()
    }
    // Cancel keeps the typed text, due date and manual category untouched.
    if (plan.verify) openVerify(plan.items, finish, 'בדיקת ההקלדה')
    else finish(plan.items)
  }

  function addSuggestion(suggestion: HistorySuggestion) {
    const ctx = ctxNow()
    if (!ctx || archived) return
    const listId = effectiveList
    if (!ctxStillCurrent(ctx, listId)) {
      showToast('הרשימה השתנתה. נסו שוב ברשימה הרצויה.')
      return
    }
    const due = newDue || ''
    // Keep the historical category (unless the user chose one) so an
    // already-open duplicate merges into quantity through addItems.
    const cat = catManual ? newCat : suggestion.cat
    setCatManual(false); setNewCat('אחר'); setNewText(''); setNewDue('')
    addItems([{ text: suggestion.text, qty: 1, unclear: false, source: suggestion.text }], due, cat, listId, ctx)
      .then((result) => showToast(addResultMessage(result) || `נוסף: ${suggestion.text}`))
      .catch(() => showToast('ההוספה נכשלה'))
    inputRef.current?.focus()
  }

  // Hebrew browser dictation. Only finalized recognition results can add.
  function toggleDictation() {
    if (recognition.current) {
      try { recognition.current.rec.stop() } catch { /* ignore */ }
      return
    }
    const SR = speechCtor()
    const ctx = ctxNow()
    if (!SR || !ctx) return
    const listId = effectiveList
    const rec = new SR()
    rec.lang = 'he-IL'; rec.interimResults = false; rec.continuous = false
    const session = { rec, text: '', failed: false }
    recognition.current = session
    setListening(true)
    const fallback = 'ההכתבה לא זמינה. אפשר להשתמש במיקרופון של המקלדת.'
    const reset = () => {
      if (recognition.current === session) recognition.current = null
      setListening(false)
    }
    rec.onresult = (e) => {
      session.text = Array.from(e.results).filter((r) => r.isFinal)
        .map((r) => r[0].transcript.trim()).filter(Boolean).join(' ')
    }
    rec.onerror = (e) => {
      session.failed = true
      if (e.error !== 'aborted') {
        showToast(e.error === 'no-speech' ? 'לא נשמע דבר. נסו שוב.' : fallback)
      }
    }
    rec.onend = () => {
      if (recognition.current !== session) return
      reset()
      if (session.failed || !session.text) return
      if (!ctxStillCurrent(ctx, listId)) {
        if (latest.current.user?.uid === ctx.uid) {
          showToast('הרשימה השתנתה. נסו שוב ברשימה הרצויה.')
        }
        return
      }
      const { items: voiceItems } = splitVoiceText(session.text, {
        learnedPhrases: latest.current.learnedPhrases,
      })
      if (!voiceItems.length) return
      if (voiceItems.length > MAX_ADD) { showToast('אפשר להוסיף עד 100 פריטים בכל פעם'); return }
      const finish = (entries: VoiceItem[]) => {
        if (!ctxStillCurrent(ctx, listId)) {
          showToast('הרשימה השתנתה. נסו שוב ברשימה הרצויה.')
          return
        }
        addItems(entries, '', null, listId, ctx)
          .then((result) => showToast(addResultMessage(result) ||
            (entries.length === 1
              ? 'נוסף: ' + entries[0].text + (qtyLabel(entries[0].qty) ? ' ' + qtyLabel(entries[0].qty) : '')
              : `נוספו ${entries.length} פריטים`)))
          .catch(() => showToast('ההוספה נכשלה'))
      }
      if (shouldVerifyVoiceItems(voiceItems)) openVerify(voiceItems, finish, 'בדיקת ההכתבה')
      else finish(voiceItems)
    }
    try { rec.start() } catch { reset(); showToast(fallback) }
  }

  function updateItem(item: ShopItem, data: Record<string, unknown>, failMsg = 'העדכון נכשל') {
    const ctx = ctxNow()
    if (!ctx) return
    updateDoc(doc(itemsCol(ctx), item.id), data).catch(() => showToast(failMsg))
  }

  function toggleDone(item: ShopItem) {
    const ctx = ctxNow()
    if (!ctx) return
    updateItem(item, { done: !item.done, doneBy: ctx.email })
  }

  function changeQty(item: ShopItem, delta: number) {
    const q = nextQty(item.qty, delta) // step 1, never below 1
    updateItem(item, q === 1 ? { qty: deleteField() } : { qty: q })
  }

  // Delete countdown (Ehud, 2026-12-25): one tap starts a small, clear
  // 5-second countdown in the row. Cancel stops it; only when it reaches
  // zero is the item soft-deleted, still with the undo notice.
  function cancelDeleteCountdown(itemId: string) {
    const timer = deleteTimers.current[itemId]
    if (timer) clearInterval(timer)
    delete deleteTimers.current[itemId]
    setDeleteCountdowns((current) => {
      if (!(itemId in current)) return current
      const next = { ...current }
      delete next[itemId]
      return next
    })
  }

  function deleteItem(item: ShopItem) {
    if (!canDeleteItem(item, user?.uid, user?.email, canDeleteAsManager)) {
      showToast('רק מי שהוסיף את הפריט יכול למחוק אותו')
      return
    }
    if (deleteTimers.current[item.id]) return
    const ctx = ctxNow()
    if (!ctx) return
    let secondsLeft = 5
    setDeleteCountdowns((current) => ({ ...current, [item.id]: secondsLeft }))
    deleteTimers.current[item.id] = setInterval(() => {
      secondsLeft -= 1
      if (secondsLeft > 0) {
        setDeleteCountdowns((current) => ({ ...current, [item.id]: secondsLeft }))
        return
      }
      cancelDeleteCountdown(item.id)
      // Do not delete after sign-out or a household switch during the wait.
      const latestCtx = ctxNow()
      if (!latestCtx || latestCtx.uid !== ctx.uid || latestCtx.hid !== ctx.hid ||
          latestCtx.mode !== ctx.mode) return
      const ref = doc(itemsCol(ctx), item.id)
      updateDoc(ref, { deleted: true, deletedAt: Date.now(), deletedBy: ctx.email })
        .catch(() => showToast('המחיקה נכשלה'))
      showToast('הפריט הוסר', () => {
        updateDoc(ref, { deleted: false, deletedAt: 0 })
          .then(() => showToast('שוחזר'))
          .catch(() => showToast('השחזור נכשל'))
      })
    }, 1000)
  }

  // ---- full app: finish purchase, history, lists, invites, actions ----
  async function finishPurchase() {
    const ctx = ctxNow()
    if (!ctx || archived) return
    const listId = effectiveList
    const done = doneItems.slice()
    setConfirmFinish(false)
    if (!done.length) { showToast('סמנו קודם את הפריטים שנקנו'); return }
    if (done.length > 400) { showToast('אפשר לסיים קנייה של עד 400 פריטים'); return }
    const ref = doc(purchasesCol(ctx))
    const name = currentList ? listName(currentList) : 'הרשימה הראשית'
    try {
      if (!navigator.onLine) {
        // Transactions need a connection; a batch queues offline in the
        // persistent cache and syncs when the connection returns.
        const batch = writeBatch(db)
        batch.set(ref, {
          kind: 'purchase', listId, listName: name,
          ...purchaseSnapshotFields(done),
          by: ctx.email, byUid: ctx.uid,
          text: 'קנייה', createdAt: serverTimestamp(),
        })
        done.forEach((i) => batch.delete(doc(itemsCol(ctx), i.id)))
        void batch.commit().catch(() => showToast('הסנכרון נכשל. בדקו את הרשימה.'))
        showToast('הקנייה נשמרה ותסתנכרן כשהחיבור יחזור', () => { void undoPurchase(ctx, ref) })
        return
      }
      await runTransaction(db, async (tx) => {
        const rows = await Promise.all(done.map((i) => tx.get(doc(itemsCol(ctx), i.id))))
        if (rows.some((d) => !d.exists() || !d.data().done || d.data().deleted ||
          (d.data().listId || MAIN_LIST) !== listId)) throw new Error('items_changed')
        const snapshots = rows.map((d) => ({ id: d.id, ...d.data() } as ShopItem))
        tx.set(ref, {
          kind: 'purchase', listId, listName: name,
          ...purchaseSnapshotFields(snapshots),
          by: ctx.email, byUid: ctx.uid,
          text: 'קנייה', createdAt: serverTimestamp(),
        })
        rows.forEach((d) => tx.delete(d.ref))
      })
      showToast('הקנייה נשמרה בהיסטוריה', () => { void undoPurchase(ctx, ref) })
    } catch (err) {
      showToast((err as Error).message === 'items_changed'
        ? 'הפריטים השתנו. בדקו את הרשימה ונסו שוב.'
        : 'לא ניתן לשמור את הקנייה כרגע. בדקו את החיבור ונסו שוב.')
    }
  }

  async function undoPurchase(ctx: Ctx, ref: ReturnType<typeof doc>) {
    if (!navigator.onLine) {
      const purchase = purchases.find((p) => p.id === ref.id)
      if (purchase) {
        const batch = writeBatch(db)
        purchaseItems(purchase).forEach((item) => {
          batch.set(doc(itemsCol(ctx), item.id), restoredItemData(item, ref.id))
        })
        batch.delete(ref)
        void batch.commit().catch(() => showToast('הסנכרון נכשל. בדקו את הרשימה.'))
        showToast('הקנייה בוטלה ותסתנכרן כשהחיבור יחזור')
        return
      }
    }
    try {
      await runTransaction(db, async (tx) => {
        const purchase = await tx.get(ref)
        if (!purchase.exists() || purchase.data().kind !== 'purchase') throw new Error('missing')
        const rows = purchaseItems(purchase.data())
        const original = await Promise.all(rows.map((i) => tx.get(doc(itemsCol(ctx), i.id))))
        if (original.some((d) => d.exists())) throw new Error('items_changed')
        rows.forEach((item) => {
          tx.set(doc(itemsCol(ctx), item.id), restoredItemData(item, ref.id))
        })
        tx.delete(ref)
      })
      showToast('הקנייה בוטלה והפריטים חזרו לרשימה')
    } catch { showToast('הביטול לא הצליח. הקנייה נשארה בהיסטוריה.') }
  }

  async function copyPurchase(p: Purchase) {
    const ctx = ctxNow()
    setCopyTarget(null)
    if (!ctx || archived) return
    const listId = p.listId || MAIN_LIST
    try {
      const batch = writeBatch(db)
      purchaseItems(p).forEach((it) => {
        const data: Record<string, unknown> = {
          text: itemName(it), done: false, due: '', cat: itemCategory(it), listId,
          createdBy: ctx.email, createdByUid: ctx.uid, createdAt: serverTimestamp(),
        }
        if (typeof it.qty === 'number' && it.qty > 0 && it.qty !== 1) data.qty = it.qty
        batch.set(doc(itemsCol(ctx)), data)
      })
      await batch.commit()
      showToast('הפריטים נוספו לרשימה. הקנייה נשארה בהיסטוריה.')
      selectList(listId)
    } catch { showToast('ההעתקה נכשלה') }
  }

  function restoreItems(arr: ShopItem[]) {
    const ctx = ctxNow()
    if (!ctx || !arr.length) return
    const allowed = arr.filter((i) =>
      canDeleteItem(i, ctx.uid, ctx.email, canDeleteAsManager) ||
      String(i.deletedBy || '').toLowerCase() === ctx.email.toLowerCase())
    if (!allowed.length) {
      showToast('רק מי שהוסיף את הפריט יכול לשחזר אותו')
      return
    }
    const batch = writeBatch(db)
    allowed.forEach((i) => batch.update(doc(itemsCol(ctx), i.id), { deleted: false, deletedAt: 0 }))
    batch.commit().then(() => showToast('שוחזר')).catch(() => showToast('השחזור נכשל'))
  }

  function clearDone() {
    const ctx = ctxNow()
    if (!ctx || !doneItems.length) { showToast('אין פריטים שנקנו'); return }
    if (!armedClear) {
      setArmedClear(true)
      setTimeout(() => setArmedClear(false), 4000)
      return
    }
    setArmedClear(false)
    // Clearing bought items follows delete permission too: mine only,
    // unless I am a manager. Finish-purchase stays a household action and
    // still moves every bought item to history.
    const arr = doneItems.filter((i) =>
      canDeleteItem(i, ctx.uid, ctx.email, canDeleteAsManager))
    const remaining = doneItems.length - arr.length
    if (!arr.length) {
      showToast('רק מי שהוסיף פריט יכול לנקות אותו')
      return
    }
    const batch = writeBatch(db)
    const now = Date.now()
    arr.forEach((i) => batch.update(doc(itemsCol(ctx), i.id),
      { deleted: true, deletedAt: now, deletedBy: ctx.email }))
    batch.commit().catch(() => showToast('המחיקה נכשלה'))
    showToast(
      (arr.length === 1 ? 'פריט אחד הוסר' : `${arr.length} פריטים הוסרו`) +
      (remaining ? `. נשארו ${remaining} של אחרים` : ''),
      () => restoreItems(arr))
  }

  async function createList(e: FormEvent) {
    e.preventDefault()
    const ctx = ctxNow()
    const name = newListName.trim().slice(0, 40)
    if (!ctx || !name) return
    const ref = doc(listsCol(ctx))
    const write = setDoc(ref, {
      kind: 'list', name, text: name, archived: false,
      createdBy: ctx.email, createdByUid: ctx.uid, createdAt: serverTimestamp(),
    })
    setNewListName('')
    setShowNewList(false)
    setPendingList(ref.id)
    selectList(ref.id)
    if (!navigator.onLine) showToast('הרשימה נוצרה ותסתנכרן כשהחיבור יחזור')
    write.catch(() => showToast('היצירה נכשלה'))
  }

  async function renameList(e: FormEvent) {
    e.preventDefault()
    const ctx = ctxNow()
    const name = renameText.trim().slice(0, 40)
    if (!ctx || !renameTarget || !name) return
    const target = renameTarget
    setRenameTarget(null)
    try {
      await setDoc(doc(listsCol(ctx), target.id), {
        kind: 'list', name, text: name, archived: Boolean(target.archived),
        createdByUid: target.createdByUid || ctx.uid,
      }, { merge: true })
      showToast('שם הרשימה נשמר')
    } catch { showToast('השמירה נכשלה') }
  }

  function setListArchived(list: ShopList, value: boolean, stay = false) {
    const ctx = ctxNow()
    if (!ctx) return
    setDoc(doc(listsCol(ctx), list.id), {
      kind: 'list', name: listName(list), text: listName(list), archived: value,
      createdByUid: list.createdByUid || ctx.uid,
    }, { merge: true }).catch(() => showToast('העדכון נכשל'))
    showToast(value ? 'הרשימה הועברה לארכיון' : 'הרשימה הוחזרה לפעילה',
      () => setListArchived(list, !value, stay))
    if (stay) setScreen('lists')
  }

  async function acceptInvite(inv: Invite) {
    const ctx = ctxNow()
    const u = user
    if (!u) return
    try {
      const batch = writeBatch(db)
      batch.set(doc(db, 'households', inv.householdId, 'members', u.uid), {
        uid: u.uid, emailLower: (u.email || '').toLowerCase(),
        role: inv.role || 'member', active: true, inviteId: inv.id,
        joinedAt: serverTimestamp(),
      })
      batch.update(doc(db, 'households', inv.householdId, 'invites', inv.id), {
        status: 'accepted', acceptedByUid: u.uid, acceptedAt: serverTimestamp(),
      })
      await batch.commit()
      localStorage.setItem('household:' + u.uid, inv.householdId)
      showToast('הצטרפת למשק הבית')
      setInvites((arr) => arr.filter((i) => i.id !== inv.id))
      if (!ctx) window.location.reload()
    } catch { showToast('ההצטרפות נכשלה. ייתכן שההזמנה פגה או בוטלה.') }
  }

  async function changeOwnPassword(e: FormEvent) {
    e.preventDefault()
    if (!user?.email) return
    if (pwNew.length < 6) { showToast('הסיסמה קצרה מדי (לפחות 6 תווים)'); return }
    if (pwNew !== pwAgain) { showToast('הסיסמאות אינן זהות'); return }
    if (pwCurrent && pwCurrent === pwNew) { showToast('בחרו סיסמה שונה מהסיסמה הנוכחית.'); return }
    setPwBusy(true)
    try {
      // Code sign-in has no password to re-enter: a fresh sign-in is recent
      // enough for Firebase. With a current password, reauthenticate first.
      if (pwCurrent) {
        await reauthenticateWithCredential(user,
          EmailAuthProvider.credential(user.email, pwCurrent))
      }
      const savedUsername = displayUsername(user.email)
      const savedPassword = pwNew
      await updatePassword(user, pwNew)
      void offerPasswordToBrowser(savedUsername, savedPassword)
      setShowSelfPw(false); setShowChoosePw(false); setPwCurrent(''); setPwNew(''); setPwAgain('')
      showToast('הסיסמה הוחלפה')
    } catch { showToast('שינוי הסיסמה נכשל. בדקו את הסיסמה הנוכחית, או היכנסו שוב בקוד ונסו מיד.') }
    finally { setPwBusy(false) }
  }

  async function doSignOut() {
    codeAttempt.current = ''
    setLoginCode('')
    setLoginMode('code')
    if (user?.email) setUsername(user.email)
    await signOut(auth)
  }

  async function installNow() {
    const prompt = installPrompt as unknown as { prompt?: () => Promise<void> } | null
    if (prompt?.prompt) {
      await prompt.prompt()
      setInstallPrompt(null)
      setShowInstall(false)
    }
  }

  const hasSpeech = typeof window !== 'undefined' && Boolean(speechCtor())
  const isIOS = typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

  const myName = myDisplayName || resolveDisplayName(user?.email, profiles)
  const myUsername = displayUsername(user?.email)
  const header = (
    <AppHeader householdName={householdName} myName={myName}
      onPersonal={() => setShowPersonal(true)} />
  )
  const installDialog = showInstall && (
    <Suspense fallback={null}><InstallDialog isIOS={isIOS} canInstall={Boolean(installPrompt)}
      onClose={() => setShowInstall(false)}
      onInstall={() => void installNow()} /></Suspense>
  )

  if (resetActive) {
    return (
      <ResetPasswordScreen
        resetAccount={resetAccount} resetPw1={resetPw1} resetPw2={resetPw2}
        showResetPw={showResetPw} resetMsg={resetMsg} toast={toast}
        onPw1={setResetPw1} onPw2={setResetPw2}
        onTogglePw={() => setShowResetPw(!showResetPw)}
        onSubmit={submitReset}
        onBack={() => {
          window.history.replaceState(null, '', window.location.pathname)
          setResetActive(false)
        }}
        onCloseToast={() => setToast(null)} />
    )
  }

  if (phase === 'loading') {
    return <div className="phone"><main className="content"><section className="empty">טוען…</section></main></div>
  }

  if (phase === 'login') {
    return (
      <LoginScreen
        loginMode={loginMode} username={username} loginCode={loginCode}
        password={password} showPassword={showPassword}
        error={error} loginMsg={loginMsg} busy={busy}
        installDialog={installDialog} toast={toast}
        onMode={(mode) => { setLoginMode(mode); setError('') }}
        onUsername={setUsername}
        onLoginCode={(v) => { codePrefilled.current = false; setLoginCode(v) }}
        onPassword={setPassword}
        onTogglePassword={() => setShowPassword(!showPassword)}
        onSubmit={(e) => { e.preventDefault(); if (loginMode === 'code') void loginWithCode(); else void login(e) }}
        onForgot={() => void forgotPassword()}
        onInstall={() => setShowInstall(true)}
        onCloseToast={() => setToast(null)} />
    )
  }

  const todayStr = todayString()
  const whoName = (email: string | null | undefined) => resolveDisplayName(email, profiles)
  const itemRow = (item: ShopItem) => (
    <ItemRow key={item.id} item={item}
      mayDelete={canDeleteItem(item, user?.uid, user?.email, canDeleteAsManager)}
      countdown={deleteCountdowns[item.id]} today={todayStr} whoName={whoName}
      onToggleDone={toggleDone} onOpenCard={setCardItemId}
      onUpdate={updateItem} onChangeQty={changeQty}
      onDelete={deleteItem} onCancelDelete={cancelDeleteCountdown} />
  )
  const invitesCard = (
    <InvitesCard invites={invites} onAccept={(inv) => void acceptInvite(inv)} />
  )
  const listRow = (l: ShopList, isArchived: boolean) => (
    <ListRow key={l.id} list={l} isArchived={isArchived}
      isCurrent={l.id === effectiveList}
      openCount={itemsForList(items, l.id).filter((i) => !i.done).length}
      meta={listMeta(l, whoName)} onSelect={selectList}
      onRename={(list) => { setRenameTarget(list); setRenameText(listName(list)) }}
      onArchive={(list, value) => setListArchived(list, value, true)} />
  )
  const { activeLists, archivedLists } = sortedActiveArchivedLists(lists)
  const itemCount = itemCountLabel
  const closeActions = () => { setActionsOpen(false); setArmedClear(false) }

  // Feature requests (issue #4): household discussion only. Every write
  // re-checks the signed-in user and household, so a switch mid-action
  // cannot write into the previous household.
  const featureCtx = () => {
    const ctx = ctxNow()
    return ctx && ctx.mode === 'household' && ctx.hid ? ctx : null
  }
  async function createFeatureRequest(title: string, body: string): Promise<boolean> {
    const ctx = featureCtx()
    if (!ctx) return false
    try {
      await setDoc(doc(collection(db, 'households', ctx.hid!, 'featureRequests')), {
        title,
        body,
        status: 'discussion',
        votes: {},
        createdBy: ctx.email,
        createdByUid: ctx.uid,
        createdByName: myDisplayName || whoName(ctx.email),
        createdAt: serverTimestamp(),
      })
      showToast('הבקשה נשלחה לדיון במשק הבית')
      return true
    } catch {
      showToast('שליחת הבקשה נכשלה, נסו שוב')
      return false
    }
  }
  function voteFeatureRequest(request: FeatureRequest, value: 1 | -1) {
    const ctx = featureCtx()
    if (!ctx) return
    const mine = request.votes?.[ctx.uid]
    const ref = doc(db, 'households', ctx.hid!, 'featureRequests', request.id)
    // Pressing the same side again removes my vote; the other side moves it.
    updateDoc(ref, { [`votes.${ctx.uid}`]: mine === value ? deleteField() : value })
      .catch(() => showToast('ההצבעה נכשלה, נסו שוב'))
  }
  function decideFeatureRequest(request: FeatureRequest, status: FeatureRequestStatus) {
    const ctx = featureCtx()
    if (!ctx || !(isManager || householdRole === 'owner')) return
    updateDoc(doc(db, 'households', ctx.hid!, 'featureRequests', request.id), {
      status,
      decidedByUid: ctx.uid,
      decidedAt: serverTimestamp(),
    }).catch(() => showToast('שמירת ההחלטה נכשלה, נסו שוב'))
  }

  return (
    <div className="phone">
      <main className="content">
        {phase === 'no-access' && (
          <>
            <header className="screen-head">
              <h1>הזמנה למשק בית</h1><span className="sp" />
              {canManage && (
                <button type="button" className="ghost-btn" onClick={() => setScreen('manage')}>
                  {manageLabel}
                </button>
              )}
              <PersonalButton myName={myName} onPersonal={() => setShowPersonal(true)} />
            </header>
            {screen === 'manage' && canManage && user ? (
              <>
                <div className="screen-head">
                  <button type="button" className="ghost-btn" onClick={() => setScreen('list')}>‹ חזרה</button>
                  <span className="sp" /><h1>{manageLabel}</h1>
                </div>
                <Suspense fallback={null}><Management user={user} globalAdmin={isManager} ownHousehold={householdId ? { id: householdId, name: householdName } : null} showToast={(m) => showToast(m)} /></Suspense>
              </>
            ) : invites.length ? invitesCard : (
              <section className="card empty">
                {invitesLoadFailed
                  ? <>בדיקת ההזמנה נכשלה כרגע, אז אי אפשר לדעת אם יש הזמנה. סגרו ופתחו שוב; אם זה חוזר, אמרו למנהל שיש תקלה בבדיקת ההזמנה לשם הכניסה <span dir="ltr">{displayUsername(user?.email)}</span>.</>
                  : <>לחשבון הזה אין עדיין גישה למשק בית. בקשו מהמנהל הזמנה לשם הכניסה <span dir="ltr">{displayUsername(user?.email)}</span>.</>}
              </section>
            )}
          </>
        )}

        {phase === 'ready' && screen === 'manage' && canManage && user && (
          <>
            <header className="screen-head">
              <button type="button" className="ghost-btn" onClick={() => setScreen('list')}>‹ חזרה</button>
              <span className="sp" /><h1>{manageLabel}</h1>
            </header>
            <Suspense fallback={null}><Management user={user} globalAdmin={isManager} ownHousehold={householdId ? { id: householdId, name: householdName } : null} showToast={(m) => showToast(m)} /></Suspense>
          </>
        )}

        {phase === 'ready' && screen !== 'manage' && (
          <>
            {header}
            {!online && <div className="offline" role="status">אין חיבור. אפשר להמשיך לעבוד, השינויים יסתנכרנו כשהחיבור יחזור.</div>}
            {online && pendingWrites && <div className="offline syncing" role="status">מסנכרן את השינויים…</div>}
            {online && !pendingWrites && justSynced && <div className="offline synced" role="status">הכול מסונכרן ✓</div>}
            <div className="lists-bar">
              <div className="list-combo">
                <span className="lp-hint">הרשימה שלי — מעבר לרשימה אחרת</span>
                <Combo label="בחירת רשימה" title="בחירת רשימה" className="list-select"
                  value={effectiveList}
                  options={[
                    ...(archived && currentList
                      ? [{ value: currentList.id, label: `${listName(currentList)} (בארכיון)` }]
                      : []),
                    ...activeLists.map((l) => ({
                      value: l.id,
                      label: listName(l),
                      hint: (() => {
                        const open = itemsForList(items, l.id).filter((i) => !i.done).length
                        return open ? itemCount(open) + ' לקנות' : 'ריקה'
                      })(),
                    })),
                    ...(!activeLists.length && !archived
                      ? [{ value: MAIN_LIST, label: 'הרשימה הראשית' }]
                      : []),
                  ]}
                  onChange={selectList} />
              </div>
              <button type="button" className="ghost-btn lists-btn"
                onClick={() => setScreen('lists')}>הרשימות</button>
            </div>

            {archived ? (
              <div className="arch">
                <span>הרשימה הזו בארכיון</span><span className="sp" />
                {currentList && (
                  <button type="button" className="rs"
                    onClick={() => setListArchived(currentList, false)}>החזר לפעילה</button>
                )}
              </div>
            ) : (
              <AddForm inputRef={inputRef} hasSpeech={hasSpeech} listening={listening}
                newText={newText} newCat={newCat} newDue={newDue}
                optionsActive={catManual || !!newDue}
                suggestions={suggestions} onSubmit={submitTyped}
                onText={(v) => {
                  setNewText(v)
                  if (!catManual) setNewCat(guessCat(v) || 'אחר')
                }}
                onPaste={(e) => {
                  const text = e.clipboardData?.getData('text/plain')
                  if (!text || !/[\r\n\u2028\u2029]/u.test(text)) return
                  e.preventDefault()
                  const field = e.currentTarget
                  field.setRangeText(text.replace(/[\r\n\u2028\u2029]+/gu, ', '),
                    field.selectionStart ?? field.value.length,
                    field.selectionEnd ?? field.value.length, 'end')
                  setNewText(field.value)
                  if (!catManual) setNewCat(guessCat(field.value) || 'אחר')
                }}
                onDictation={toggleDictation} onSuggestion={addSuggestion}
                onCategory={(cat) => { setCatManual(true); setNewCat(cat) }}
                onDue={setNewDue} />
            )}

            <div className="shop-tools">
              <div>
                <h2>לקנות</h2>
                <div className="sub">
                  {openCount ? itemCount(openCount)
                    : doneItems.length ? 'הכל נקנה 🎉' : '0 פריטים'}
                </div>
              </div>
              <ActionsMenu open={actionsOpen} isManager={canManage} manageLabel={manageLabel}
                showFeatureRequests={mode === 'household' && Boolean(householdId)}
                archived={archived} armedClear={armedClear} doneCount={doneItems.length}
                onToggle={setActionsOpen}
                onLists={() => { closeActions(); setScreen('lists') }}
                onManage={() => { closeActions(); setScreen('manage') }}
                onFeatureRequests={() => { closeActions(); setShowFeatureRequests(true) }}
                onFinish={() => {
                  closeActions()
                  if (doneItems.length) setConfirmFinish(true)
                  else showToast('סמנו קודם את הפריטים שנקנו')
                }}
                onClear={() => { if (armedClear) closeActions(); clearDone() }} />
            </div>

            <FilterSearchBar filterActive={filterActive} showFilter={showFilter}
              showSearch={showSearch} searchText={searchText} searchQuery={searchQuery}
              searchRef={searchRef} onOpenFilter={() => setShowFilter(true)}
              onToggleSearch={() => setShowSearch((v) => !v)}
              onSearchText={setSearchText}
              onClearSearch={() => { setSearchText(''); searchRef.current?.focus() }} />
            {(filterActive || searchQuery) && filteredOpenItems.length === 0 && filteredDoneItems.length === 0 && (
              <section className="card empty">{searchQuery ? 'לא נמצאו פריטים בחיפוש.' : 'אין פריטים שמתאימים לסינון.'}</section>
            )}

            {invitesCard}
            {error && <p className="error" role="alert">{error}</p>}
            {listItems.length === 0 && (
              <section className="card empty">
                {archived ? 'הרשימה ריקה.' : 'הרשימה ריקה. הוסיפו את הפריט הראשון.'}
              </section>
            )}
            {openCategories.map(([category, catItems]) => (
              <section key={category}>
                <div className="sec" data-category={category}>{category}</div>
                <div className="card"><ul className="items">{catItems.map(itemRow)}</ul></div>
              </section>
            ))}
            {filteredDoneItems.length > 0 && (
              <details className="shop-done">
                <summary>
                  <span className="chev" aria-hidden="true" />
                  נקנו · {itemCount(filteredDoneItems.length)}
                </summary>
                <div className="card">
                  <ul className="items">{sortItems(filteredDoneItems).map(itemRow)}</ul>
                </div>
              </details>
            )}

            <Suspense fallback={null}><PurchaseHistorySection history={history} archived={archived}
              whoName={whoName} onCopy={setCopyTarget} /></Suspense>
            <Suspense fallback={null}><RemovedItemsSection trashItems={trashItems}
              canRestore={(i) => canDeleteItem(i, user?.uid, user?.email, canDeleteAsManager) ||
                String(i.deletedBy || '').toLowerCase() ===
                  String(user?.email || '').toLowerCase()}
              onRestore={(i) => restoreItems([i])} /></Suspense>
          </>
        )}
      </main>

      {showFeatureRequests && mode === 'household' && householdId && user && (
        <Suspense fallback={null}><FeatureRequestsDialog
          householdId={householdId}
          householdName={householdName}
          uid={user.uid}
          email={user.email || ''}
          displayName={myDisplayName || whoName(user.email)}
          isManager={canDeleteAsManager}
          requests={featureRequests}
          onClose={() => setShowFeatureRequests(false)}
          onCreate={createFeatureRequest}
          onVote={voteFeatureRequest}
          onDecision={decideFeatureRequest}
        /></Suspense>
      )}

      {showFilter && (
        <Suspense fallback={null}><FilterDialog sortByDate={sortByDate} categoryOptions={categoryOptions}
          categoryFilters={categoryFilters} addedByOptions={addedByOptions}
          effectiveAddedByFilters={effectiveAddedByFilters}
          onClose={() => setShowFilter(false)} onSortByDate={setSortByDate}
          onToggleCategory={(category) => setCategoryFilters((prev) => prev.includes(category)
            ? prev.filter((c) => c !== category) : [...prev, category])}
          onTogglePerson={(key) => setAddedByFilters((prev) => prev.includes(key)
            ? prev.filter((k) => k !== key) : [...prev, key])}
          onClear={() => { setCategoryFilters(DEFAULT_CATEGORY_FILTERS); setAddedByFilters([]); setSortByDate(true) }} /></Suspense>
      )}

      {phase === 'ready' && screen === 'lists' && (
        <Suspense fallback={null}><ListsDialog
          activeRows={activeLists.map((l) => listRow(l, false))}
          archivedRows={archivedLists.map((l) => listRow(l, true))}
          hasArchived={archivedLists.length > 0}
          onClose={() => setScreen('list')}
          onNewList={() => setShowNewList(true)} /></Suspense>
      )}

      {showNewList && (
        <Suspense fallback={null}><NewListDialog value={newListName} onValue={setNewListName}
          onClose={() => setShowNewList(false)} onSubmit={createList} /></Suspense>
      )}

      {confirmFinish && (
        <Suspense fallback={null}><FinishPurchaseDialog doneCount={doneItems.length}
          onClose={() => setConfirmFinish(false)}
          onFinish={() => void finishPurchase()} /></Suspense>
      )}

      {copyTarget && (
        <Suspense fallback={null}><CopyPurchaseDialog onClose={() => setCopyTarget(null)}
          onCopy={() => void copyPurchase(copyTarget)} /></Suspense>
      )}

      {renameTarget && (
        <Suspense fallback={null}><RenameListDialog value={renameText} onValue={setRenameText}
          onClose={() => setRenameTarget(null)} onSubmit={renameList} /></Suspense>
      )}

      {showChoosePw && user && (
        <ChoosePasswordDialog username={myUsername} newPassword={pwNew} again={pwAgain}
          showFields={showSelfPwFields} busy={pwBusy}
          onNewPassword={setPwNew} onAgain={setPwAgain}
          onToggleFields={() => setShowSelfPwFields(!showSelfPwFields)}
          onSkip={() => setShowChoosePw(false)} onSubmit={changeOwnPassword} />
      )}

      {showRecoveryEmail && user && (
        <Suspense fallback={null}><RecoveryEmailDialog value={recoveryEmailText} busy={recoveryEmailBusy}
          currentEmail={user.email || ''} onValue={setRecoveryEmailText}
          onClose={() => setShowRecoveryEmail(false)}
          onSubmit={(e) => void submitRecoveryEmail(e)} /></Suspense>
      )}

      {showSelfPw && (
        <Suspense fallback={null}><SelfPasswordDialog email={user?.email || ''} username={myUsername} current={pwCurrent}
          newPassword={pwNew} again={pwAgain} showFields={showSelfPwFields}
          busy={pwBusy} onCurrent={setPwCurrent} onNewPassword={setPwNew}
          onAgain={setPwAgain}
          onToggleFields={() => setShowSelfPwFields(!showSelfPwFields)}
          onClose={() => setShowSelfPw(false)} onSubmit={changeOwnPassword} /></Suspense>
      )}

      {showPersonal && user && (
        <Suspense fallback={null}><PersonalDialog myName={myName} myUsername={myUsername}
          myDisplayName={myDisplayName} householdName={householdName}
          themeSettings={themeSettings} onClose={() => setShowPersonal(false)}
          onTheme={openThemeScreen}
          onName={() => {
            setShowPersonal(false); setNameText(myDisplayName || myName); setShowName(true)
          }}
          onPassword={() => { setShowPersonal(false); setShowSelfPw(true) }}
          recoveryEmailLabel={user.email && !user.email.endsWith('.shoppinglist') ? user.email : ''}
          onRecoveryEmail={() => { setShowPersonal(false); setShowRecoveryEmail(true) }}
          onInstall={() => { setShowPersonal(false); setShowInstall(true) }}
          onSignOut={() => { setShowPersonal(false); void doSignOut() }} /></Suspense>
      )}

      {showTheme && user && (
        <Suspense fallback={null}><ThemeDialog draft={themeDraft} myName={myName} onDraft={setThemeDraft}
          onClose={() => setShowTheme(false)} onReset={resetThemeScreen}
          onSave={saveThemeScreen} /></Suspense>
      )}

      {showName && (
        <Suspense fallback={null}><DisplayNameDialog value={nameText} busy={nameBusy} onValue={setNameText}
          onClose={() => setShowName(false)} onSubmit={saveDisplayName} /></Suspense>
      )}

      {cardItem && cardSummary && (
        <Suspense fallback={null}><ItemCardDialog item={cardItem} summary={cardSummary} whoName={whoName}
          onClose={() => setCardItemId(null)} onUpdate={updateItem} /></Suspense>
      )}

      {installDialog}

      {verify && (
        <Suspense fallback={null}><VerifyDialog title={verify.title} items={verify.items}
          onItems={(items) => setVerify({ ...verify, items })}
          onClose={() => setVerify(null)} onConfirm={confirmVerify} /></Suspense>
      )}

      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
    </div>
  )
}

