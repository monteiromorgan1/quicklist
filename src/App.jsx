import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
} from 'firebase/firestore';
import {
  Plus,
  Check,
  Eye,
  EyeOff,
  Share2,
  Trash2,
  ChevronDown,
  ChevronRight,
  Tag,
  Users,
  X,
  Edit3,
  Sparkles,
  FolderPlus,
  MoreHorizontal,
  ArrowRight,
  Copy,
  RotateCcw,
  Layers,
  Link2,
  ClipboardPaste,
} from 'lucide-react';

// --- Firebase Configuration & Initialization ---
const firebaseConfig =
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : {
        apiKey: 'AIzaSyCVnsAUVLZlyIxQHrEJR_7855dbWNljkMk',
        authDomain: 'my-quicklist.firebaseapp.com',
        projectId: 'my-quicklist',
        storageBucket: 'my-quicklist.firebasestorage.app',
        messagingSenderId: '554617523337',
        appId: '1:554617523337:web:4ba5bc68a814e4fedf4a58',
      };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'quicklist-prod';

// LocalStorage keys so phones remember your room & active list between sessions
const STORAGE_ROOM_KEY = 'quicklist_saved_room_v1';
const STORAGE_LIST_KEY = 'quicklist_saved_list_v1';

// Default seed data for a smooth first-time experience
const DEFAULT_ROOM = 'DEMO-LIST';
const SEED_LISTS = [
  {
    id: 'groceries',
    name: 'Groceries',
    order: 0,
    categories: ['Produce', 'Dairy & Fridge', 'Bakery', 'Pantry'],
  },
  {
    id: 'hardware',
    name: 'Hardware Store',
    order: 1,
    categories: ['Paint & Prep', 'Electrical', 'Hardware'],
  },
];
const SEED_ITEMS = [
  {
    text: 'Honeycrisp Apples',
    category: 'Produce',
    listId: 'groceries',
    completed: false,
    createdAt: 1000,
  },
  {
    text: 'Baby Spinach',
    category: 'Produce',
    listId: 'groceries',
    completed: true,
    createdAt: 1001,
  },
  {
    text: 'Avocados (3)',
    category: 'Produce',
    listId: 'groceries',
    completed: false,
    createdAt: 1002,
  },
  {
    text: 'Oat Milk',
    category: 'Dairy & Fridge',
    listId: 'groceries',
    completed: false,
    createdAt: 1003,
  },
  {
    text: 'Greek Yogurt',
    category: 'Dairy & Fridge',
    listId: 'groceries',
    completed: false,
    createdAt: 1004,
  },
  {
    text: 'Sourdough Loaf',
    category: 'Bakery',
    listId: 'groceries',
    completed: true,
    createdAt: 1005,
  },
  {
    text: 'Olive Oil',
    category: 'Pantry',
    listId: 'groceries',
    completed: false,
    createdAt: 1006,
  },
  {
    text: 'Painter’s Tape (1.5")',
    category: 'Paint & Prep',
    listId: 'hardware',
    completed: false,
    createdAt: 1007,
  },
  {
    text: '120-Grit Sandpaper',
    category: 'Paint & Prep',
    listId: 'hardware',
    completed: true,
    createdAt: 1008,
  },
  {
    text: '9V Batteries (2-pack)',
    category: 'Electrical',
    listId: 'hardware',
    completed: false,
    createdAt: 1009,
  },
  {
    text: 'Command Picture Strips',
    category: 'Hardware',
    listId: 'hardware',
    completed: false,
    createdAt: 1010,
  },
];

const SUGGESTED_CATEGORIES = [
  'Produce',
  'Dairy & Fridge',
  'Bakery',
  'Pantry',
  'Meat & Seafood',
  'Frozen',
  'Household',
  'General',
];

// Helper to sanitize room code input
const normalizeRoomCode = (code) => {
  return (code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
};

// Helper to generate a memorable random room code
const generateRoomCode = () => {
  const words = [
    'HOME',
    'CART',
    'LIST',
    'SYNC',
    'PANTRY',
    'FRESH',
    'FAMILY',
    'SHOP',
  ];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${word}-${num}`;
};

export default function App() {
  // Authentication State
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  // Room & Navigation State (URL ?room= param > localStorage > DEFAULT_ROOM)
  const [roomCode, setRoomCode] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const urlRoom = new URLSearchParams(window.location.search).get('room');
        if (urlRoom) {
          const cleanUrlRoom = normalizeRoomCode(urlRoom);
          if (cleanUrlRoom) return cleanUrlRoom;
        }
        const savedRoom = localStorage.getItem(STORAGE_ROOM_KEY);
        if (savedRoom) {
          const cleanSaved = normalizeRoomCode(savedRoom);
          if (cleanSaved) return cleanSaved;
        }
      }
    } catch (e) {
      // Ignore storage access errors in restricted contexts
    }
    return DEFAULT_ROOM;
  });

  const [activeListId, setActiveListId] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        return localStorage.getItem(STORAGE_LIST_KEY) || 'groceries';
      }
    } catch (e) {}
    return 'groceries';
  });
  const [hideChecked, setHideChecked] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState({});

  // Data State from Firestore
  const [lists, setLists] = useState([]);
  const [items, setItems] = useState([]);
  const [isSyncing, setIsSyncing] = useState(true);
  const seededRoomsRef = useRef(new Set());

  // Quick-Add Bar State
  const [newItemText, setNewItemText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Produce');
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [quickNewCategoryName, setQuickNewCategoryName] = useState('');

  // Modals & UI Overlays
  const [toastMessage, setToastMessage] = useState(null);
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [showNewListModal, setShowNewListModal] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [editingList, setEditingList] = useState(null); // { id, name }
  const [editingItem, setEditingItem] = useState(null); // { id, text, category }
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryManagerInput, setNewCategoryManagerInput] = useState('');
  const [renamingCategory, setRenamingCategory] = useState(null); // { oldName, newName }
  const [showBulkImportModal, setShowBulkImportModal] = useState(false);
  const [bulkImportText, setBulkImportText] = useState('');

  // Toast helper
  const triggerToast = (msg) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // 1. Initialize Firebase Authentication FIRST
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (
          typeof __initial_auth_token !== 'undefined' &&
          __initial_auth_token
        ) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Authentication error:', err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // 2. Subscribe to Lists & Items in the active Room Code
  useEffect(() => {
    if (!user || !roomCode) return;

    setIsSyncing(true);
    const cleanRoom = normalizeRoomCode(roomCode) || DEFAULT_ROOM;

    // Strict public data path structure: /artifacts/{appId}/public/data/{collectionName}
    const listsColRef = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `room_${cleanRoom}_lists`
    );
    const itemsColRef = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `room_${cleanRoom}_items`
    );

    // Seed initial room data if DEMO-LIST is completely empty on first visit
    const checkAndSeedRoom = async () => {
      if (seededRoomsRef.current.has(cleanRoom)) return;
      seededRoomsRef.current.add(cleanRoom);

      try {
        const listSnap = await getDocs(listsColRef);
        if (listSnap.empty) {
          if (cleanRoom === DEFAULT_ROOM) {
            for (const l of SEED_LISTS) {
              await setDoc(doc(listsColRef, l.id), {
                name: l.name,
                order: l.order,
                categories: l.categories || [],
                createdAt: Date.now(),
              });
            }
            for (const item of SEED_ITEMS) {
              await addDoc(itemsColRef, item);
            }
          } else {
            // For any brand-new custom room code, create a default "Groceries" list so it's immediately ready
            await setDoc(doc(listsColRef, 'main'), {
              name: 'Groceries',
              order: 0,
              categories: ['Produce', 'Dairy & Fridge', 'Bakery', 'Pantry'],
              createdAt: Date.now(),
            });
          }
        }
      } catch (err) {
        console.error('Error initializing room:', err);
      }
    };

    checkAndSeedRoom();

    const unsubLists = onSnapshot(
      listsColRef,
      (snapshot) => {
        const fetchedLists = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        fetchedLists.sort(
          (a, b) =>
            (a.order ?? 0) - (b.order ?? 0) ||
            (a.createdAt ?? 0) - (b.createdAt ?? 0)
        );
        setLists(fetchedLists);
        setIsSyncing(false);
      },
      (error) => {
        console.error('Lists snapshot error:', error);
        setIsSyncing(false);
      }
    );

    const unsubItems = onSnapshot(
      itemsColRef,
      (snapshot) => {
        const fetchedItems = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setItems(fetchedItems);
      },
      (error) => {
        console.error('Items snapshot error:', error);
      }
    );

    return () => {
      unsubLists();
      unsubItems();
    };
  }, [user, roomCode]);

  // Keep activeListId valid whenever lists update & persist to localStorage
  useEffect(() => {
    if (lists.length === 0) return;
    const exists = lists.some((l) => l.id === activeListId);
    if (!exists) {
      setActiveListId(lists[0].id);
    }
  }, [lists, activeListId]);

  // Persist active roomCode and activeListId locally & keep URL ?room= synced
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && roomCode) {
        localStorage.setItem(STORAGE_ROOM_KEY, roomCode);
        const url = new URL(window.location.href);
        url.searchParams.set('room', roomCode);
        window.history.replaceState({}, '', url.toString());
      }
    } catch (e) {}
  }, [roomCode]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && activeListId) {
        localStorage.setItem(STORAGE_LIST_KEY, activeListId);
      }
    } catch (e) {}
  }, [activeListId]);

  // Filter items for the current active list
  const currentListItems = useMemo(() => {
    return items.filter((item) => item.listId === activeListId);
  }, [items, activeListId]);

  // Count completed items in current list
  const checkedCount = useMemo(() => {
    return currentListItems.filter((item) => item.completed).length;
  }, [currentListItems]);

  const activeListObj = useMemo(() => {
    return lists.find((l) => l.id === activeListId);
  }, [lists, activeListId]);

  // Available categories in the current list (explicitly saved on list + any used by items + smart defaults)
  const availableCategories = useMemo(() => {
    const savedOnList = Array.isArray(activeListObj?.categories)
      ? activeListObj.categories
      : [];
    const fromItems = currentListItems
      .map((i) => (i.category || 'General').trim())
      .filter(Boolean);

    const combined = new Set([...savedOnList, ...fromItems]);
    if (combined.size === 0) {
      SUGGESTED_CATEGORIES.forEach((cat) => combined.add(cat));
    } else if (!combined.has('General')) {
      combined.add('General');
    }
    return Array.from(combined);
  }, [activeListObj, currentListItems]);

  // Keep selected category sensible when switching lists
  useEffect(() => {
    if (
      availableCategories.length > 0 &&
      !availableCategories.includes(selectedCategory)
    ) {
      setSelectedCategory(availableCategories[0]);
    }
  }, [activeListId, availableCategories, selectedCategory]);

  // Group items by category
  const groupedItems = useMemo(() => {
    const visibleItems = hideChecked
      ? currentListItems.filter((item) => !item.completed)
      : currentListItems;

    const groups = {};
    visibleItems.forEach((item) => {
      const cat = (item.category || 'General').trim();
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });

    // Sort items within each category: unchecked first, then by creation order
    Object.keys(groups).forEach((cat) => {
      groups[cat].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
    });

    // Sort category headers: categories with unchecked items first, alphabetical fallback
    return Object.entries(groups).sort(([catA, itemsA], [catB, itemsB]) => {
      const aHasUnchecked = itemsA.some((i) => !i.completed);
      const bHasUnchecked = itemsB.some((i) => !i.completed);
      if (aHasUnchecked !== bHasUnchecked) return aHasUnchecked ? -1 : 1;
      return catA.localeCompare(catB);
    });
  }, [currentListItems, hideChecked]);

  // --- Firestore Actions ---
  const getItemsCollection = () => {
    const cleanRoom = normalizeRoomCode(roomCode) || DEFAULT_ROOM;
    return collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `room_${cleanRoom}_items`
    );
  };

  const getListsCollection = () => {
    const cleanRoom = normalizeRoomCode(roomCode) || DEFAULT_ROOM;
    return collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `room_${cleanRoom}_lists`
    );
  };

  // Ensure a category name is saved onto the active list's categories array so empty categories persist
  const persistCategoryToList = async (categoryName) => {
    const trimmed = (categoryName || '').trim();
    if (!user || !trimmed || !activeListObj) return;
    const currentCats = Array.isArray(activeListObj.categories)
      ? activeListObj.categories
      : [];
    if (!currentCats.includes(trimmed)) {
      try {
        await updateDoc(doc(getListsCollection(), activeListObj.id), {
          categories: [...currentCats, trimmed],
        });
      } catch (err) {
        console.error('Failed to persist category:', err);
      }
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!user || !newItemText.trim()) return;

    const categoryToUse = (selectedCategory || 'General').trim();
    const textToAdd = newItemText.trim();
    setNewItemText('');

    try {
      await persistCategoryToList(categoryToUse);
      await addDoc(getItemsCollection(), {
        text: textToAdd,
        category: categoryToUse,
        listId: activeListId,
        completed: false,
        createdAt: Date.now(),
      });
    } catch (err) {
      console.error('Failed to add item:', err);
      triggerToast('Could not add item. Try again.');
    }
  };

  // Parse pasted text from AnyList or any plain-text list into categorized items
  const parsePastedListText = (rawText) => {
    const lines = (rawText || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    let currentCat = (selectedCategory || 'General').trim();
    const parsed = [];

    // Common AnyList uppercase section headers (e.g., "PRODUCE", "DAIRY:", "BAKERY & BREAD")
    const knownSectionHeaders = new Set([
      'PRODUCE',
      'DAIRY',
      'DAIRY & EGGS',
      'DAIRY & FRIDGE',
      'BAKERY',
      'BAKERY & BREAD',
      'MEAT',
      'MEAT & SEAFOOD',
      'SEAFOOD',
      'FROZEN',
      'PANTRY',
      'CANNED GOODS',
      'BEVERAGES',
      'DRINKS',
      'SNACKS',
      'CONDIMENTS',
      'SPICES',
      'HOUSEHOLD',
      'PERSONAL CARE',
      'DELI',
      'OTHER',
      'UNCATEGORIZED',
    ]);

    for (const rawLine of lines) {
      // Skip AnyList shared list title headers like "Groceries (12 items)"
      if (/^.+ \(\d+\s+items?\)$/i.test(rawLine)) continue;

      // Detect category headers:
      // 1) Lines ending with ":" (e.g. "Produce:")
      // 2) Markdown headings (e.g. "## Produce")
      // 3) ALL-CAPS lines without bullet markers that match known grocery sections or have no numbers
      const colonHeaderMatch = rawLine.match(/^([^:•\-\*\[\]]{2,35}):$/);
      const mdHeaderMatch = rawLine.match(/^#{1,3}\s+(.+)$/);
      const isAllCapsHeader =
        !/^[\-\*\•\u2022\[\(]/.test(rawLine) &&
        rawLine.length >= 3 &&
        rawLine.length <= 32 &&
        rawLine === rawLine.toUpperCase() &&
        /[A-Z]/.test(rawLine) &&
        (knownSectionHeaders.has(rawLine) || !/\d/.test(rawLine));

      if (colonHeaderMatch) {
        const cleanHeader = colonHeaderMatch[1].trim();
        currentCat = cleanHeader.charAt(0).toUpperCase() + cleanHeader.slice(1);
        continue;
      }
      if (mdHeaderMatch) {
        currentCat = mdHeaderMatch[1].trim();
        continue;
      }
      if (isAllCapsHeader) {
        currentCat = rawLine
          .toLowerCase()
          .replace(/\b\w/g, (ch) => ch.toUpperCase());
        continue;
      }

      // Clean bullet prefixes ("- ", "* ", "• ", "[ ] ", "[x] ")
      const isAlreadyChecked = /^\[[xX]\]\s+/.test(rawLine);
      const cleanedItem = rawLine
        .replace(/^(\[[ xX]?\]|[\-\*\•\u2022\u25E6\u25AA])\s*/, '')
        .trim();

      if (cleanedItem) {
        parsed.push({
          text: cleanedItem,
          category: currentCat || 'General',
          completed: isAlreadyChecked,
        });
      }
    }

    return parsed;
  };

  const parsedPreviewItems = useMemo(() => {
    return parsePastedListText(bulkImportText);
  }, [bulkImportText, selectedCategory]);

  const handleBulkImportSubmit = async (e) => {
    e.preventDefault();
    if (!user || parsedPreviewItems.length === 0) return;

    const toImport = [...parsedPreviewItems];
    setBulkImportText('');
    setShowBulkImportModal(false);

    try {
      // Persist any newly detected categories onto the active list
      const distinctCats = Array.from(new Set(toImport.map((i) => i.category)));
      const existingCats = Array.isArray(activeListObj?.categories)
        ? activeListObj.categories
        : [];
      const mergedCats = Array.from(
        new Set([...existingCats, ...distinctCats])
      );

      if (activeListObj && mergedCats.length !== existingCats.length) {
        await updateDoc(doc(getListsCollection(), activeListObj.id), {
          categories: mergedCats,
        });
      }

      const baseTime = Date.now();
      await Promise.all(
        toImport.map((item, idx) =>
          addDoc(getItemsCollection(), {
            text: item.text,
            category: item.category,
            listId: activeListId,
            completed: item.completed,
            createdAt: baseTime + idx,
          })
        )
      );

      triggerToast(
        `Imported ${toImport.length} item${toImport.length === 1 ? '' : 's'}!`
      );
    } catch (err) {
      console.error('Failed to import items:', err);
      triggerToast('Could not import items. Try again.');
    }
  };

  // Detect multi-line paste directly into the Quick-Add box and open Bulk Import pre-filled
  const handleQuickInputPaste = (e) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (
      pasted.includes('\n') &&
      pasted.trim().split(/\r?\n/).filter(Boolean).length > 1
    ) {
      e.preventDefault();
      setBulkImportText(pasted);
      setShowBulkImportModal(true);
    }
  };

  const handleQuickCreateCategory = async (e) => {
    e.preventDefault();
    const trimmed = quickNewCategoryName.trim();
    if (!trimmed) return;
    await persistCategoryToList(trimmed);
    setSelectedCategory(trimmed);
    setQuickNewCategoryName('');
    setShowCategoryPicker(false);
    triggerToast(`Category "${trimmed}" ready`);
  };

  const handleCreateCategoryInManager = async (e) => {
    e.preventDefault();
    const trimmed = newCategoryManagerInput.trim();
    if (!trimmed) return;
    await persistCategoryToList(trimmed);
    setSelectedCategory(trimmed);
    setNewCategoryManagerInput('');
    triggerToast(`Added category "${trimmed}"`);
  };

  const handleRenameCategory = async (e) => {
    e.preventDefault();
    if (!user || !renamingCategory || !activeListObj) return;
    const oldName = renamingCategory.oldName;
    const newName = renamingCategory.newName.trim();
    setRenamingCategory(null);

    if (!newName || oldName === newName) return;

    try {
      // 1. Update category array on the active list
      const baseCats = Array.isArray(activeListObj.categories)
        ? activeListObj.categories
        : availableCategories;
      const updatedCats = Array.from(
        new Set(baseCats.map((c) => (c === oldName ? newName : c)))
      );
      if (!updatedCats.includes(newName)) updatedCats.push(newName);

      await updateDoc(doc(getListsCollection(), activeListObj.id), {
        categories: updatedCats,
      });

      // 2. Reassign all items in this list that used the old category name
      const itemsToUpdate = currentListItems.filter(
        (i) => (i.category || 'General').trim() === oldName
      );
      await Promise.all(
        itemsToUpdate.map((item) =>
          updateDoc(doc(getItemsCollection(), item.id), { category: newName })
        )
      );

      if (selectedCategory === oldName) {
        setSelectedCategory(newName);
      }
      triggerToast(`Renamed to "${newName}"`);
    } catch (err) {
      console.error('Failed to rename category:', err);
      triggerToast('Could not rename category');
    }
  };

  const handleDeleteCategory = async (catName) => {
    if (!user || !activeListObj || catName === 'General') return;
    try {
      // 1. Remove from saved list categories (ensure General stays available if items move there)
      const baseCats = Array.isArray(activeListObj.categories)
        ? activeListObj.categories
        : availableCategories;
      const filteredCats = baseCats.filter((c) => c !== catName);
      if (!filteredCats.includes('General')) {
        filteredCats.push('General');
      }

      await updateDoc(doc(getListsCollection(), activeListObj.id), {
        categories: filteredCats,
      });

      // 2. Safely move any items in that category to "General" (never delete items)
      const affectedItems = currentListItems.filter(
        (i) => (i.category || 'General').trim() === catName
      );
      await Promise.all(
        affectedItems.map((item) =>
          updateDoc(doc(getItemsCollection(), item.id), { category: 'General' })
        )
      );

      if (selectedCategory === catName) {
        setSelectedCategory('General');
      }
      triggerToast(
        affectedItems.length > 0
          ? `Removed "${catName}" & moved ${affectedItems.length} item${
              affectedItems.length === 1 ? '' : 's'
            } to General`
          : `Removed category "${catName}"`
      );
    } catch (err) {
      console.error('Failed to delete category:', err);
    }
  };

  const handleToggleItem = async (item) => {
    if (!user) return;
    try {
      const itemDocRef = doc(getItemsCollection(), item.id);
      await updateDoc(itemDocRef, {
        completed: !item.completed,
      });
    } catch (err) {
      console.error('Failed to toggle item:', err);
    }
  };

  const handleDeleteItem = async (itemId) => {
    if (!user) return;
    try {
      await deleteDoc(doc(getItemsCollection(), itemId));
      setEditingItem(null);
      triggerToast('Item removed');
    } catch (err) {
      console.error('Failed to delete item:', err);
    }
  };

  const handleSaveEditedItem = async (e) => {
    e.preventDefault();
    if (!user || !editingItem || !editingItem.text.trim()) return;
    const updatedCategory = editingItem.category.trim() || 'General';
    try {
      await persistCategoryToList(updatedCategory);
      await updateDoc(doc(getItemsCollection(), editingItem.id), {
        text: editingItem.text.trim(),
        category: updatedCategory,
      });
      setEditingItem(null);
      triggerToast('Item updated');
    } catch (err) {
      console.error('Failed to update item:', err);
    }
  };

  const handleUncrossAll = async () => {
    if (!user) return;
    const completedItems = currentListItems.filter((i) => i.completed);
    if (completedItems.length === 0) return;

    try {
      await Promise.all(
        completedItems.map((item) =>
          updateDoc(doc(getItemsCollection(), item.id), { completed: false })
        )
      );
      setHideChecked(false);
      triggerToast(
        `Uncrossed ${completedItems.length} item${
          completedItems.length === 1 ? '' : 's'
        }`
      );
    } catch (err) {
      console.error('Failed to uncross items:', err);
      triggerToast('Could not uncross items');
    }
  };

  const handleCreateList = async (e) => {
    e.preventDefault();
    if (!user || !newListName.trim()) return;
    const name = newListName.trim();
    setNewListName('');
    setShowNewListModal(false);

    try {
      const docRef = await addDoc(getListsCollection(), {
        name,
        order: lists.length,
        categories: ['General'],
        createdAt: Date.now(),
      });
      setActiveListId(docRef.id);
      triggerToast(`Created "${name}"`);
    } catch (err) {
      console.error('Failed to create list:', err);
    }
  };

  const handleRenameList = async (e) => {
    e.preventDefault();
    if (!user || !editingList || !editingList.name.trim()) return;
    try {
      await updateDoc(doc(getListsCollection(), editingList.id), {
        name: editingList.name.trim(),
      });
      setEditingList(null);
      triggerToast('List renamed');
    } catch (err) {
      console.error('Failed to rename list:', err);
    }
  };

  const handleDeleteList = async (listId) => {
    if (!user || lists.length <= 1) {
      triggerToast('You must keep at least one list');
      return;
    }
    try {
      await deleteDoc(doc(getListsCollection(), listId));
      // Also clean up items belonging to that list
      const itemsToDelete = items.filter((i) => i.listId === listId);
      await Promise.all(
        itemsToDelete.map((i) => deleteDoc(doc(getItemsCollection(), i.id)))
      );
      setEditingList(null);
      triggerToast('List deleted');
    } catch (err) {
      console.error('Failed to delete list:', err);
    }
  };

  const handleShareRoomCode = async () => {
    // Build a direct invite URL (?room=CODE) so tapping the link on a phone opens this exact room immediately
    let shareUrl = '';
    try {
      if (
        typeof window !== 'undefined' &&
        window.location.origin.startsWith('http')
      ) {
        const url = new URL(window.location.origin + window.location.pathname);
        url.searchParams.set('room', roomCode);
        shareUrl = url.toString();
      }
    } catch (e) {}

    const sharePayload = shareUrl || roomCode;

    try {
      // Use native iOS/mobile share sheet when available
      if (typeof navigator !== 'undefined' && navigator.share && shareUrl) {
        await navigator.share({
          title: `Join "${roomCode}" on QuickList`,
          text: `Tap to open our shared list (${roomCode}):`,
          url: shareUrl,
        });
        return;
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(sharePayload);
        triggerToast(
          shareUrl ? 'Invite link copied!' : `Room code "${roomCode}" copied!`
        );
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = sharePayload;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        triggerToast(
          shareUrl ? 'Invite link copied!' : `Room code "${roomCode}" copied!`
        );
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        triggerToast(`Room Code: ${roomCode}`);
      }
    }
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(roomInput);
    if (!cleaned) return;
    setRoomCode(cleaned);
    setRoomInput('');
    setShowRoomModal(false);
    triggerToast(`Switched to room ${cleaned}`);
  };

  const handleCreateNewRoom = () => {
    const freshCode = generateRoomCode();
    setRoomCode(freshCode);
    setShowRoomModal(false);
    triggerToast(`Created room ${freshCode}`);
  };

  const toggleCategoryCollapse = (category) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0C0E] text-zinc-100 flex flex-col items-center selection:bg-blue-500 selection:text-white font-sans">
      {/* iOS Safe-Area & Typography Styles */}
      <style>{`
        .pt-safe { padding-top: max(env(safe-area-inset-top, 12px), 12px); }
        .pb-safe { padding-bottom: max(env(safe-area-inset-bottom, 14px), 14px); }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: scale(0.97); }
          to { opacity: 1; transform: scale(1); }
        }
        .animate-sheet { animation: slideUp 0.24s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-pop { animation: fadeIn 0.18s ease-out; }
      `}</style>

      {/* Main Mobile/iPad Centered Container */}
      <div className="w-full max-w-xl min-h-[100dvh] flex flex-col bg-[#0B0C0E] relative sm:border-x sm:border-zinc-800/80">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 bg-[#121418]/90 backdrop-blur-xl border-b border-zinc-800/90 pt-safe">
          {/* Top Bar: Room Switcher & Live Share */}
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <button
              onClick={() => {
                setRoomInput('');
                setShowRoomModal(true);
              }}
              className="flex items-center gap-2 bg-[#1C1E24] hover:bg-[#242730] active:scale-[0.98] transition-all px-3 py-2 rounded-full border border-zinc-800 min-h-[40px]"
              aria-label="Switch or create room code"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    isSyncing ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                ></span>
                <span
                  className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                    isSyncing ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                ></span>
              </span>
              <span className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
                Room
              </span>
              <span className="text-sm font-bold text-zinc-100 tracking-tight">
                {roomCode}
              </span>
              <ChevronDown className="w-4 h-4 text-zinc-500" />
            </button>

            <button
              onClick={handleShareRoomCode}
              className="flex items-center gap-1.5 bg-[#0A84FF] hover:bg-[#3399FF] active:scale-[0.97] transition-all text-white font-semibold text-sm px-3.5 py-2 rounded-full shadow-sm min-h-[40px]"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>
          </div>

          {/* Horizontal Scrollable List Switcher Pills */}
          <div className="px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {lists.map((list) => {
              const isActive = list.id === activeListId;
              const listUncheckedCount = items.filter(
                (i) => i.listId === list.id && !i.completed
              ).length;

              return (
                <div key={list.id} className="flex items-center shrink-0">
                  <button
                    onClick={() => setActiveListId(list.id)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-full text-[15px] font-semibold transition-all min-h-[40px] ${
                      isActive
                        ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                        : 'bg-[#1C1E24] text-zinc-300 border border-zinc-800 hover:bg-[#242730] active:bg-zinc-800'
                    }`}
                  >
                    <span>{list.name}</span>
                    {listUncheckedCount > 0 && (
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
                          isActive
                            ? 'bg-zinc-900/15 text-zinc-900'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {listUncheckedCount}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}

            <button
              onClick={() => {
                setNewListName('');
                setShowNewListModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold text-[#3898FF] bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 border border-[#0A84FF]/25 active:scale-[0.97] transition-all shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New List</span>
            </button>
          </div>

          {/* Sub-Header Controls: List Title + Uncross All + Categories + Hide Checked */}
          <div className="px-4 py-2 bg-[#16181D]/95 border-t border-zinc-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-zinc-100 truncate">
                {activeListObj?.name || 'List'}
              </h1>
              {activeListObj && (
                <button
                  onClick={() =>
                    setEditingList({
                      id: activeListObj.id,
                      name: activeListObj.name,
                    })
                  }
                  className="p-1.5 text-zinc-400 hover:text-zinc-200 active:bg-zinc-800 rounded-full transition-colors shrink-0"
                  aria-label="Edit list name"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {checkedCount > 0 && (
                <button
                  onClick={handleUncrossAll}
                  className="flex items-center gap-1 text-xs font-semibold text-[#3898FF] bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 border border-[#0A84FF]/25 active:scale-[0.97] px-2.5 py-2 rounded-full transition-all min-h-[36px]"
                  title="Reset all crossed-off items for reuse"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Uncross All ({checkedCount})</span>
                </button>
              )}

              <button
                onClick={() => {
                  setRenamingCategory(null);
                  setNewCategoryManagerInput('');
                  setShowCategoryManager(true);
                }}
                className="flex items-center gap-1 text-xs font-semibold text-zinc-200 bg-[#1C1E24] hover:bg-[#252830] active:bg-zinc-800 border border-zinc-800 px-2.5 py-2 rounded-full transition-all min-h-[36px]"
                title="Create, rename, or remove categories"
              >
                <Layers className="w-3.5 h-3.5 text-zinc-400" />
                <span className="hidden xs:inline sm:inline">Categories</span>
              </button>

              <button
                onClick={() => setHideChecked((prev) => !prev)}
                className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-2 rounded-full border transition-all min-h-[36px] ${
                  hideChecked
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                    : 'bg-[#1C1E24] text-zinc-200 border-zinc-800 hover:bg-[#252830] active:bg-zinc-800'
                }`}
              >
                {hideChecked ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show ({checkedCount})</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide Checked</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Categorized List Body */}
        <main className="flex-1 px-4 pt-4 pb-48 space-y-5">
          {!authReady ? (
            <div className="py-16 text-center text-zinc-500 text-sm">
              Connecting to live room...
            </div>
          ) : groupedItems.length === 0 ? (
            <div className="bg-[#16181D] rounded-2xl p-8 text-center border border-zinc-800/90 mt-4">
              <div className="w-12 h-12 rounded-full bg-[#0A84FF]/15 text-[#3898FF] flex items-center justify-center mx-auto mb-3">
                <Check className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-zinc-100 mb-1">
                {currentListItems.length > 0 && hideChecked
                  ? 'All items checked off!'
                  : 'This list is empty'}
              </h2>
              <p className="text-sm text-zinc-400 max-w-xs mx-auto">
                {currentListItems.length > 0 && hideChecked
                  ? `You have ${checkedCount} crossed-off item${
                      checkedCount === 1 ? '' : 's'
                    } hidden from view.`
                  : 'Add an item below and pick a category. Anyone with your room code sees updates instantly.'}
              </p>
              {currentListItems.length > 0 && hideChecked && (
                <button
                  onClick={() => setHideChecked(false)}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#3898FF] bg-[#0A84FF]/15 border border-[#0A84FF]/25 px-4 py-2.5 rounded-full"
                >
                  <Eye className="w-4 h-4" />
                  <span>Show Checked Items</span>
                </button>
              )}
            </div>
          ) : (
            groupedItems.map(([category, categoryItems]) => {
              const isCollapsed = !!collapsedCategories[category];
              const uncheckedInCat = categoryItems.filter(
                (i) => !i.completed
              ).length;

              return (
                <section key={category} className="space-y-1.5">
                  {/* Category Header */}
                  <button
                    onClick={() => toggleCategoryCollapse(category)}
                    className="w-full flex items-center justify-between px-1 py-1 text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-zinc-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-500" />
                      )}
                      <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        {category}
                      </h2>
                    </div>
                    <span className="text-xs font-semibold text-zinc-500">
                      {uncheckedInCat} left
                    </span>
                  </button>

                  {/* iOS Dark Grouped Card Container */}
                  {!isCollapsed && (
                    <div className="bg-[#16181D] rounded-2xl border border-zinc-800/90 overflow-hidden divide-y divide-zinc-800/70">
                      {categoryItems.map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between min-h-[54px] transition-colors ${
                            item.completed
                              ? 'bg-[#121418]/80'
                              : 'bg-[#16181D] active:bg-[#1E2128]'
                          }`}
                        >
                          {/* Primary Tap Target: Toggles Strike-through */}
                          <button
                            type="button"
                            onClick={() => handleToggleItem(item)}
                            className="flex-1 flex items-center gap-3.5 px-4 py-3 text-left min-h-[54px] focus:outline-none"
                          >
                            {/* Circular iOS Checkbox */}
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-2 transition-all duration-150 ${
                                item.completed
                                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white scale-100'
                                  : 'border-zinc-600 bg-[#1C1E24]'
                              }`}
                            >
                              {item.completed && (
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              )}
                            </span>

                            {/* Item Text with Strike-Through */}
                            <span
                              className={`text-[16px] leading-snug transition-all duration-150 ${
                                item.completed
                                  ? 'line-through text-zinc-500 decoration-zinc-500 decoration-2'
                                  : 'text-zinc-100 font-medium'
                              }`}
                            >
                              {item.text}
                            </span>
                          </button>

                          {/* Secondary Edit / Recategorize Action */}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingItem({
                                id: item.id,
                                text: item.text,
                                category: item.category || 'General',
                              })
                            }
                            aria-label={`Edit ${item.text}`}
                            className="px-3.5 py-3 text-zinc-600 hover:text-zinc-300 active:text-zinc-100 min-h-[54px] flex items-center justify-center"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </main>

        {/* Pinned Bottom Quick-Add Bar (iOS Dark Glass) */}
        <div className="fixed bottom-0 left-0 right-0 z-30 flex justify-center pointer-events-none">
          <div className="w-full max-w-xl bg-[#16181D]/95 backdrop-blur-xl border-t border-zinc-800/90 px-3.5 pt-2.5 pb-6 sm:pb-safe shadow-[0_-8px_28px_rgba(0,0,0,0.45)] pointer-events-auto">
            <form onSubmit={handleAddItem} className="space-y-2">
              {/* Tappable Category Selector Trigger + Paste List + Manage Shortcut */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowCategoryPicker(true)}
                  className="inline-flex items-center gap-1.5 bg-[#0A84FF]/15 hover:bg-[#0A84FF]/25 border border-[#0A84FF]/25 active:scale-[0.98] text-[#3898FF] px-3 py-1.5 rounded-xl text-xs font-bold transition-all max-w-[55%]"
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {selectedCategory || 'General'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkImportText('');
                      setShowBulkImportModal(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white bg-[#22252C] hover:bg-[#2A2E37] border border-zinc-800 px-2.5 py-1.5 rounded-lg transition-colors"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-[#3898FF]" />
                    <span>Paste List</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRenamingCategory(null);
                      setNewCategoryManagerInput('');
                      setShowCategoryManager(true);
                    }}
                    className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 px-2 py-1.5 rounded-lg transition-colors"
                  >
                    Categories
                  </button>
                </div>
              </div>

              {/* Input + Add Button (16px font prevents iOS Safari zoom) */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  onPaste={handleQuickInputPaste}
                  placeholder={`Add to ${
                    activeListObj?.name || 'list'
                  } (or paste list)...`}
                  className="flex-1 bg-[#22252C] text-zinc-100 placeholder-zinc-500 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-[16px] font-medium focus:outline-none focus:ring-2 focus:ring-[#0A84FF] focus:bg-[#262A33] transition-all min-h-[46px]"
                />
                <button
                  type="submit"
                  disabled={!newItemText.trim()}
                  className="bg-[#0A84FF] disabled:bg-[#22252C] disabled:text-zinc-600 text-white font-semibold px-4 rounded-xl min-h-[46px] flex items-center justify-center active:scale-95 transition-all shrink-0"
                  aria-label="Add item"
                >
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Floating Toast Notification */}
        {toastMessage && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 animate-pop pointer-events-none">
            <div className="bg-zinc-900/95 border border-zinc-700/80 text-zinc-100 text-sm font-semibold px-4 py-2.5 rounded-full shadow-xl flex items-center gap-2 backdrop-blur-md">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
          </div>
        )}

        {/* MODAL 1: Switch / Create Room Code */}
        {showRoomModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet space-y-5 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#3898FF]" />
                  <h3 className="text-lg font-bold text-zinc-100">
                    Shared Room
                  </h3>
                </div>
                <button
                  onClick={() => setShowRoomModal(false)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-[#1E2028] border border-zinc-800 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-zinc-400 uppercase">
                    Current Room Code
                  </p>
                  <p className="text-lg font-extrabold text-zinc-100 tracking-wide">
                    {roomCode}
                  </p>
                </div>
                <button
                  onClick={handleShareRoomCode}
                  className="flex items-center gap-1.5 bg-[#0A84FF] px-3.5 py-2 rounded-xl text-sm font-semibold text-white active:scale-95 transition-transform"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Share Link</span>
                </button>
              </div>

              <form onSubmit={handleJoinRoom} className="space-y-2.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Join Existing Room Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    placeholder="e.g. FAMILY-42"
                    className="flex-1 bg-[#22252C] border border-zinc-800 rounded-xl px-3.5 py-3 text-[16px] font-bold uppercase tracking-wider text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                  />
                  <button
                    type="submit"
                    disabled={!roomInput.trim()}
                    className="bg-zinc-100 disabled:bg-[#22252C] disabled:text-zinc-600 text-zinc-950 font-semibold px-4 rounded-xl flex items-center gap-1"
                  >
                    <span>Join</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>

              <div className="pt-2 border-t border-zinc-800/80 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleCreateNewRoom}
                  className="w-full py-3 rounded-xl bg-[#0A84FF]/15 border border-[#0A84FF]/25 text-[#3898FF] font-bold text-sm flex items-center justify-center gap-2 active:bg-[#0A84FF]/25"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Brand New Private Room</span>
                </button>
                {roomCode !== DEFAULT_ROOM && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoomCode(DEFAULT_ROOM);
                      setShowRoomModal(false);
                    }}
                    className="w-full py-2.5 rounded-xl text-zinc-400 hover:text-zinc-200 font-semibold text-xs"
                  >
                    Return to {DEFAULT_ROOM}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODAL 2: Create New List */}
        {showNewListModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderPlus className="w-5 h-5 text-[#3898FF]" />
                  <h3 className="text-lg font-bold text-zinc-100">New List</h3>
                </div>
                <button
                  onClick={() => setShowNewListModal(false)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateList} className="space-y-4">
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="e.g. Target, Weekend Trip, Costco"
                  className="w-full bg-[#22252C] border border-zinc-800 rounded-xl px-4 py-3 text-[16px] font-semibold text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={!newListName.trim()}
                  className="w-full py-3.5 rounded-xl bg-[#0A84FF] disabled:bg-[#22252C] disabled:text-zinc-600 text-white font-bold text-[16px]"
                >
                  Create List
                </button>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: Edit / Delete List */}
        {editingList && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-zinc-100">
                  List Settings
                </h3>
                <button
                  onClick={() => setEditingList(null)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleRenameList} className="space-y-3">
                <label className="block text-xs font-bold uppercase text-zinc-400">
                  List Name
                </label>
                <input
                  type="text"
                  value={editingList.name}
                  onChange={(e) =>
                    setEditingList({ ...editingList, name: e.target.value })
                  }
                  className="w-full bg-[#22252C] border border-zinc-800 rounded-xl px-4 py-3 text-[16px] font-semibold text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                />
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#0A84FF] text-white font-bold text-[15px]"
                >
                  Save Name
                </button>
              </form>

              {lists.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDeleteList(editingList.id)}
                  className="w-full py-3 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400 font-bold text-[15px] flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete List</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* MODAL 4: Edit Item / Change Category / Delete */}
        {editingItem && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet space-y-4 shadow-2xl max-h-[88dvh] flex flex-col">
              <div className="flex items-center justify-between shrink-0">
                <h3 className="text-lg font-bold text-zinc-100">Edit Item</h3>
                <button
                  onClick={() => setEditingItem(null)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleSaveEditedItem}
                className="space-y-4 flex-1 flex flex-col min-h-0"
              >
                <div className="shrink-0">
                  <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5">
                    Item Name
                  </label>
                  <input
                    type="text"
                    value={editingItem.text}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, text: e.target.value })
                    }
                    className="w-full bg-[#22252C] border border-zinc-800 rounded-xl px-4 py-3 text-[16px] font-semibold text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                  />
                </div>

                <div className="flex-1 flex flex-col min-h-0">
                  <label className="block text-xs font-bold uppercase text-zinc-400 mb-1.5 shrink-0">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editingItem.category}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        category: e.target.value,
                      })
                    }
                    placeholder="Type or pick a category below"
                    className="w-full bg-[#22252C] border border-zinc-800 rounded-xl px-4 py-3 text-[16px] font-medium text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF] mb-2 shrink-0"
                  />
                  {/* Vertically Scrollable Category List (Touch + Mouse Wheel friendly) */}
                  <div className="overflow-y-auto overscroll-contain max-h-44 rounded-xl border border-zinc-800 divide-y divide-zinc-800/80 bg-[#1C1E24]">
                    {availableCategories.map((cat) => {
                      const isSelected = editingItem.category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setEditingItem({ ...editingItem, category: cat })
                          }
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                            isSelected
                              ? 'bg-[#0A84FF]/20 text-[#3898FF]'
                              : 'text-zinc-300 hover:bg-[#242730]'
                          }`}
                        >
                          <span>{cat}</span>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#3898FF]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2 pt-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(editingItem.id)}
                    className="px-4 py-3.5 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400 font-bold flex items-center justify-center"
                    aria-label="Delete item"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3.5 rounded-xl bg-[#0A84FF] text-white font-bold text-[16px]"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 5: Vertically Scrollable Quick Category Picker (Works on Touch & PC Mouse Wheel) */}
        {showCategoryPicker && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowCategoryPicker(false)}
          >
            <div
              className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet shadow-2xl max-h-[80dvh] flex flex-col space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Tag className="w-5 h-5 text-[#3898FF]" />
                  <h3 className="text-lg font-bold text-zinc-100">
                    Select Category
                  </h3>
                </div>
                <button
                  onClick={() => setShowCategoryPicker(false)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Vertical List */}
              <div className="overflow-y-auto overscroll-contain flex-1 min-h-0 rounded-2xl border border-zinc-800 divide-y divide-zinc-800/80 bg-[#1C1E24]">
                {availableCategories.map((cat) => {
                  const isSelected = selectedCategory === cat;
                  const count = currentListItems.filter(
                    (i) => (i.category || 'General').trim() === cat
                  ).length;

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setShowCategoryPicker(false);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-3.5 text-left transition-colors min-h-[48px] ${
                        isSelected
                          ? 'bg-[#0A84FF]/20 text-[#3898FF] font-bold'
                          : 'bg-[#1C1E24] hover:bg-[#242730] text-zinc-200 font-medium'
                      }`}
                    >
                      <span className="text-[15px]">{cat}</span>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs text-zinc-500 font-semibold">
                          {count}
                        </span>
                        {isSelected && (
                          <Check className="w-4 h-4 text-[#3898FF] stroke-[2.5]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Create New Category Right Inside Picker */}
              <form
                onSubmit={handleQuickCreateCategory}
                className="pt-1 flex gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={quickNewCategoryName}
                  onChange={(e) => setQuickNewCategoryName(e.target.value)}
                  placeholder="Create new category..."
                  className="flex-1 bg-[#22252C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-[16px] font-medium text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                />
                <button
                  type="submit"
                  disabled={!quickNewCategoryName.trim()}
                  className="bg-[#0A84FF] disabled:bg-[#22252C] disabled:text-zinc-600 text-white font-bold px-4 rounded-xl text-sm shrink-0"
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 6: Full Category Manager (Create, Rename, Remove) */}
        {showCategoryManager && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowCategoryManager(false)}
          >
            <div
              className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet shadow-2xl max-h-[85dvh] flex flex-col space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-zinc-100">
                    Manage Categories
                  </h3>
                  <p className="text-xs text-zinc-400">
                    For {activeListObj?.name || 'current list'}
                  </p>
                </div>
                <button
                  onClick={() => setShowCategoryManager(false)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Add New Category Form */}
              <form
                onSubmit={handleCreateCategoryInManager}
                className="flex gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={newCategoryManagerInput}
                  onChange={(e) => setNewCategoryManagerInput(e.target.value)}
                  placeholder="New category name (e.g. Snacks)"
                  className="flex-1 bg-[#22252C] border border-zinc-800 rounded-xl px-3.5 py-2.5 text-[16px] font-medium text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                />
                <button
                  type="submit"
                  disabled={!newCategoryManagerInput.trim()}
                  className="bg-[#0A84FF] disabled:bg-[#22252C] disabled:text-zinc-600 text-white font-bold px-4 rounded-xl text-sm flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Create</span>
                </button>
              </form>

              {/* Scrollable List of Editable Categories */}
              <div className="overflow-y-auto overscroll-contain flex-1 min-h-0 rounded-2xl border border-zinc-800 divide-y divide-zinc-800/80 bg-[#1C1E24]">
                {availableCategories.map((cat) => {
                  const itemCount = currentListItems.filter(
                    (i) => (i.category || 'General').trim() === cat
                  ).length;
                  const isRenamingThis = renamingCategory?.oldName === cat;

                  return (
                    <div
                      key={cat}
                      className="px-3.5 py-3 bg-[#1C1E24] flex items-center justify-between gap-2 min-h-[52px]"
                    >
                      {isRenamingThis ? (
                        <form
                          onSubmit={handleRenameCategory}
                          className="flex-1 flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={renamingCategory.newName}
                            onChange={(e) =>
                              setRenamingCategory({
                                ...renamingCategory,
                                newName: e.target.value,
                              })
                            }
                            className="flex-1 bg-[#262A33] border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[16px] sm:text-sm font-semibold text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#0A84FF]"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 rounded-lg bg-[#0A84FF] text-white text-xs font-bold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingCategory(null)}
                            className="px-2 py-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-zinc-100 truncate">
                              {cat}
                            </p>
                            <p className="text-xs text-zinc-500">
                              {itemCount} item{itemCount === 1 ? '' : 's'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setRenamingCategory({
                                  oldName: cat,
                                  newName: cat,
                                })
                              }
                              className="p-2 text-zinc-400 hover:text-[#3898FF] hover:bg-[#0A84FF]/15 rounded-lg transition-colors"
                              aria-label={`Rename ${cat}`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {cat !== 'General' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat)}
                                className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 rounded-lg transition-colors"
                                aria-label={`Remove ${cat}`}
                                title="Remove category (items move to General)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODAL 7: Bulk Paste / Import from AnyList */}
        {showBulkImportModal && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowBulkImportModal(false)}
          >
            <div
              className="w-full max-w-md bg-[#16181D] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-sheet shadow-2xl max-h-[88dvh] flex flex-col space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <ClipboardPaste className="w-5 h-5 text-[#3898FF]" />
                  <div>
                    <h3 className="text-lg font-bold text-zinc-100">
                      Paste from AnyList
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Automatically detects categories & items
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowBulkImportModal(false)}
                  className="p-2 bg-[#22252C] rounded-full text-zinc-400 hover:text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleBulkImportSubmit}
                className="flex-1 flex flex-col min-h-0 space-y-3"
              >
                <textarea
                  value={bulkImportText}
                  onChange={(e) => setBulkImportText(e.target.value)}
                  placeholder={`Paste your copied AnyList text here...\n\nExample:\nPRODUCE\n- Bananas\n- Avocados\nDAIRY\n- Oat Milk`}
                  rows={6}
                  className="w-full bg-[#22252C] border border-zinc-800 rounded-2xl p-3.5 text-[16px] sm:text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#0A84FF] resize-none shrink-0"
                  autoFocus
                />

                {parsedPreviewItems.length > 0 && (
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#1C1E24] border border-zinc-800 rounded-xl p-3 space-y-1.5 max-h-40">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Ready to import ({parsedPreviewItems.length} item
                      {parsedPreviewItems.length === 1 ? '' : 's'})
                    </p>
                    <div className="divide-y divide-zinc-800/70">
                      {parsedPreviewItems.map((p, idx) => (
                        <div
                          key={idx}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-zinc-100 font-medium truncate">
                            {p.text}
                          </span>
                          <span className="text-[#3898FF] bg-[#0A84FF]/15 px-2 py-0.5 rounded-md font-semibold shrink-0">
                            {p.category}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={parsedPreviewItems.length === 0}
                  className="w-full py-3.5 rounded-xl bg-[#0A84FF] disabled:bg-[#22252C] disabled:text-zinc-600 text-white font-bold text-[16px] shrink-0"
                >
                  {parsedPreviewItems.length > 0
                    ? `Import ${parsedPreviewItems.length} Item${
                        parsedPreviewItems.length === 1 ? '' : 's'
                      }`
                    : 'Paste List Text Above'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
