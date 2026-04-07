import Editor from './src/index';
// Import dark theme manually since index doesn't include it
import './src/css/theme/dark.css';

import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile, exists, readDir } from '@tauri-apps/plugin-fs';
import { open as openExternal } from '@tauri-apps/plugin-shell';

const appWindow = getCurrentWindow();

// --- STATE MANAGEMENT ---
interface TabData {
  id: string; // The absolute file path, or 'untitled-X'
  name: string;
  content: string;
  isUnsaved: boolean;
}

let tabs: TabData[] = [];
let activeTabId: string | null = null;
let untitledCount = 0;
let isSwitchingTabs = false;
let currentWorkspace: string | null = null;

function getActiveTab() {
  return tabs.find(t => t.id === activeTabId);
}

function renderTabs() {
  const container = document.getElementById('tabs-container');
  if (!container) return;
  
  // Keep the 'new tab' button, clear everything else
  const newTabBtn = document.getElementById('action-new-tab');
  container.innerHTML = '';
  
  tabs.forEach(tab => {
    const tabEl = document.createElement('div');
    tabEl.className = `tab ${tab.id === activeTabId ? 'active' : ''}`;
    tabEl.innerHTML = `
      <span class="tab-title">${tab.name}${tab.isUnsaved ? ' *' : ''}</span>
      <div class="tab-close"><svg viewBox="0 0 10 10"><path d="M1,1 L9,9 M9,1 L1,9" stroke="currentColor" stroke-width="1.5"/></svg></div>
    `;
    
    // Switch tab
    tabEl.addEventListener('click', () => switchTab(tab.id));
    
    // Close tab
    const closeBtn = tabEl.querySelector('.tab-close');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(tab.id);
    });
    
    container.appendChild(tabEl);
  });
  
  if (newTabBtn) container.appendChild(newTabBtn);
}

function switchTab(id: string) {
  // Save current editor state to active tab before switching
  const currentTab = getActiveTab();
  if (currentTab && !isSwitchingTabs) {
    currentTab.content = editor.getMarkdown();
  }
  
  const targetTab = tabs.find(t => t.id === id);
  if (!targetTab) return;
  
  activeTabId = id;
  isSwitchingTabs = true;
  editor.setMarkdown(targetTab.content, false);
  
  // Update sidebar highlight if applicable
  document.querySelectorAll('.sidebar-item').forEach(el => {
    if (el.getAttribute('title') === id) el.classList.add('selected');
    else el.classList.remove('selected');
  });
  
  // force scroll to top
  setTimeout(() => {
    editor.moveCursorToStart(false);
    editor.setScrollTop(0);
    isSwitchingTabs = false;
  }, 10);
  
  renderTabs();
}

function createNewTab(initialContent = '', filepath?: string) {
  const id = filepath || `untitled-${++untitledCount}`;
  // Extract filename from filepath simply avoiding Tauri path plugin strictly
  let name = id;
  if (filepath) {
    const parts = filepath.replace(/\//g, '\\').split('\\');
    name = parts[parts.length - 1];
  }
  const newTab: TabData = { id, name, content: initialContent, isUnsaved: !filepath && initialContent.length > 0 };
  tabs.push(newTab);
  switchTab(newTab.id);
}

async function closeTab(id: string) {
  const targetTab = tabs.find(t => t.id === id);
  if (targetTab?.isUnsaved) {
    const confirmClose = confirm(`Save changes to ${targetTab.name}?`);
    if (confirmClose) {
      if (id.startsWith('untitled-')) {
        await handleAction('save'); 
      } else {
        await writeTextFile(id, targetTab.content);
      }
    }
  }
  
  tabs = tabs.filter(t => t.id !== id);
  if (tabs.length === 0) {
    createNewTab(); // Provide at least one empty state
  } else if (activeTabId === id) {
    switchTab(tabs[tabs.length - 1].id);
  } else {
    renderTabs();
  }
}

// --- WORKSPACE SIDEBAR LOGIC ---
async function populateSidebar(folder: string) {
  const container = document.getElementById('sidebar-content');
  if (!container) return;
  container.innerHTML = '<div style="padding: 12px; color: #666; font-size: 12px;">Scanning for markdown files...</div>';
  
  try {
    const entries = await readDir(folder);
    container.innerHTML = '';
    
    // Sort directories vs files implicitly by scanning only .md for now
    const mdFiles = entries.filter(e => e.isFile && e.name.toLowerCase().endsWith('.md')).sort((a,b) => a.name.localeCompare(b.name));
    
    if (mdFiles.length === 0) {
      container.innerHTML = '<div style="padding: 12px; color: #666; font-size: 12px;">No .md files found.</div>';
      return;
    }
    
    for (const f of mdFiles) {
       const absolutePath = `${folder}\\${f.name}`;
       const el = document.createElement('div');
       el.className = 'sidebar-item';
       if (absolutePath === activeTabId) el.classList.add('selected');
       el.innerText = f.name;
       el.title = absolutePath;
       
       el.onclick = async () => {
          if (tabs.some(t => t.id === absolutePath)) {
            switchTab(absolutePath);
          } else {
            console.log(`Loading Workspace File: ${absolutePath}`);
            const content = await readTextFile(absolutePath);
            createNewTab(content, absolutePath);
          }
       };
       container.appendChild(el);
    }
  } catch (err) {
    console.error(`Sidebar error: ${err}`);
    container.innerHTML = '<div style="padding: 12px; color: #ff4444; font-size: 12px;">Failed to read folder permissions.</div>';
  }
}

// --- EDITOR LOGIC ---
const editor = new Editor({
  el: document.querySelector('#editor-container') as HTMLElement,
  height: '100%',
  initialEditType: 'markdown',
  previewStyle: 'vertical',
  theme: 'dark'
});

editor.on('change', () => {
  if (isSwitchingTabs) return;
  const currentTab = getActiveTab();
  if (currentTab) {
    // Only trigger re-render if it transitioned from saved -> unsaved
    if (!currentTab.isUnsaved) {
      currentTab.isUnsaved = true;
      renderTabs();
    }
  }
});

// --- LINK INTERCEPTOR ROUTING ---
document.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;
  const anchor = target.closest('a');
  if (anchor) {
    const href = anchor.getAttribute('href');
    if (!href) return;
    
    // Ignore internal anchor jumps and manually scroll since TOAST UI might block native behavior
    if (href.startsWith('#')) {
      e.preventDefault();
      e.stopPropagation();
      console.log("Attempting manual scroll to inner markdown anchor: " + href);
      
      const targetId = href.substring(1);
      // Try to find the element by ID or name
      const targetEl = document.getElementById(targetId) || document.querySelector(`[name="${targetId}"]`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        // Fallback: TOAST UI often doesn't generate IDs for headings.
        // We do a manual text search across all headings in the editor.
        const targetText = targetId.replace(/-/g, ' ').toLowerCase();
        const headers = document.querySelectorAll('.toastui-editor-contents h1, .toastui-editor-contents h2, .toastui-editor-contents h3, .toastui-editor-contents h4');
        
        let found = false;
        headers.forEach(h => {
             if (h.textContent?.toLowerCase().replace(/[^a-z0-9 ]/g, '').includes(targetText.replace(/[^a-z0-9 ]/g, ''))) {
                h.scrollIntoView({ behavior: 'smooth', block: 'start' });
                found = true;
             }
        });
        
        if (!found) {
           console.log("Could not find internal anchor target for text: " + targetText);
        }
      }
      return; 
    }

    e.preventDefault();
    e.stopPropagation(); // Stop Toast from handling it
    console.log(`Intercepted link click: ${href}`);
    
    // HTTP handling
    if (href.startsWith('http://') || href.startsWith('https://')) {
      console.log(`Opening external URL via shell: ${href}`);
      await openExternal(href);
      return;
    }
    
    // Local file routing
    const currentTab = getActiveTab();
    if (!currentTab || currentTab.id.startsWith('untitled-')) {
      console.error("Link Routing Error: Cannot resolve relative paths inside an unsaved document.");
      alert("Cannot reliably route relative links from an unsaved workspace tab. Please save root file first via Ctrl+S.");
      return;
    }
    
    // Very basic resolving (Windows native fallback)
    const currentDir = currentTab.id.substring(0, currentTab.id.lastIndexOf('\\'));
    const targetPath = href.startsWith('./') ? href.substring(2) : href;
    const absolutePath = `${currentDir}\\${targetPath.replace(/\//g, '\\')}`;
    console.log(`Resolved Absolute Link Target: ${absolutePath}`);
    
    try {
      const fileExists = await exists(absolutePath);
      console.log(`Tauri FS exists() check returned: ${fileExists}`);
      if (fileExists) {
        if (tabs.some(t => t.id === absolutePath)) {
          console.log("Tab already open. Switching.");
          switchTab(absolutePath);
        } else {
          console.log("Loading file content...");
          const content = await readTextFile(absolutePath);
          createNewTab(content, absolutePath);
        }
      } else {
        const askCreate = confirm(`The file '${targetPath}' does not exist locally. Would you like to create it?`);
        if (askCreate) {
          console.log("Creating new file...");
          await writeTextFile(absolutePath, `# ${targetPath}\n\nStart typing...\n`);
          const content = await readTextFile(absolutePath);
          createNewTab(content, absolutePath);
        }
      }
    } catch (err) {
      console.error(`Tauri Security/FS Error inside link routing: ${err}`);
      alert("Tauri Security Block: Action blocked by implicit filesystem scope. (Open target folder properly via Epic 1 Sidebar to fix this)");
    }
  }
}, { capture: true });

// --- MENUS & HOTKEYS ---
document.getElementById('titlebar-minimize')?.addEventListener('click', () => appWindow.minimize());
document.getElementById('titlebar-maximize')?.addEventListener('click', () => appWindow.toggleMaximize());
document.getElementById('titlebar-close')?.addEventListener('click', () => appWindow.close());
document.getElementById('action-new-tab')?.addEventListener('click', () => createNewTab());

let activeMenu: string | null = null;
const menus = ['file', 'edit', 'view', 'help'];

function closeAllMenus() {
  menus.forEach(menuId => {
    document.getElementById(`dropdown-${menuId}`)?.classList.remove('show');
    document.getElementById(`menu-${menuId}`)?.classList.remove('active');
  });
  activeMenu = null;
}

menus.forEach(menuId => {
  document.getElementById(`menu-${menuId}`)?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeMenu === menuId) {
      closeAllMenus();
    } else {
      closeAllMenus();
      document.getElementById(`dropdown-${menuId}`)?.classList.add('show');
      document.getElementById(`menu-${menuId}`)?.classList.add('active');
      activeMenu = menuId;
    }
  });
});

document.addEventListener('click', closeAllMenus);

async function handleAction(action: string) {
  closeAllMenus();
  switch (action) {
    case 'exit':
      appWindow.close();
      break;
    case 'new':
      createNewTab();
      break;
    case 'open':
      try {
        const selected = await open({
          filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }]
        });
        if (typeof selected === 'string') {
          if (tabs.some(t => t.id === selected)) {
             switchTab(selected);
          } else {
             const content = await readTextFile(selected);
             createNewTab(content, selected);
          }
        }
      } catch (err) {
        console.error("Failed to open file", err);
      }
      break;
    case 'open-folder':
      try {
        const selected = await open({
          directory: true,
          multiple: false
        });
        if (typeof selected === 'string') {
          currentWorkspace = selected;
          populateSidebar(selected);
        }
      } catch (err) {
        console.error("Failed to open directory", err);
      }
      break;
    case 'save':
      try {
        const currentTab = getActiveTab();
        if (!currentTab) return;
        
        let pathTarget = currentTab.id;
        
        if (pathTarget.startsWith('untitled-')) {
          const selected = await save({
            filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }]
          });
          if (typeof selected === 'string') {
            pathTarget = selected;
            currentTab.id = selected;
            const parts = selected.replace(/\//g, '\\').split('\\');
            currentTab.name = parts[parts.length - 1];
          } else {
            return; // user cancelled
          }
        }
        
        // Sync DOM -> State before flush
        currentTab.content = editor.getMarkdown();
        await writeTextFile(pathTarget, currentTab.content);
        currentTab.isUnsaved = false;
        renderTabs();
      } catch (err) {
        console.error("Failed to save file", err);
      }
      break;
    case 'undo':
      editor.exec('undo');
      break;
    case 'redo':
      editor.exec('redo');
      break;
    case 'toggle-preview':
      const currentStyle = editor.getCurrentPreviewStyle();
      editor.changePreviewStyle(currentStyle === 'vertical' ? 'tab' : 'vertical');
      break;
    case 'about':
      alert("Toast UI Desktop version 0.2.0-beta");
      break;
  }
}

['new', 'open', 'open-folder', 'save', 'exit', 'undo', 'redo', 'toggle-preview', 'about'].forEach(action => {
  document.getElementById(`action-${action}`)?.addEventListener('click', () => handleAction(action));
});

document.getElementById('btn-open-sidebar-folder')?.addEventListener('click', () => handleAction('open-folder'));

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.shiftKey && !e.altKey) {
    if (e.key.toLowerCase() === 'n') { e.preventDefault(); handleAction('new'); }
    if (e.key.toLowerCase() === 'o') { e.preventDefault(); handleAction('open'); }
    if (e.key.toLowerCase() === 's') { e.preventDefault(); handleAction('save'); }
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); handleAction('undo'); }
    if (e.key.toLowerCase() === 'y') { e.preventDefault(); handleAction('redo'); }
    if (e.key.toLowerCase() === 'p') { e.preventDefault(); handleAction('toggle-preview'); }
    if (e.key.toLowerCase() === 'w') { e.preventDefault(); if (activeTabId) closeTab(activeTabId); }
  }
});

// Initialize workspace
createNewTab('# Welcome to Tauri Desktop Editor\n\nThis is a native multi-document environment.');
