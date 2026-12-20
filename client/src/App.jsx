import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ConfirmDialog } from './components/ConfirmDialog.jsx';
import { ExportModal } from './components/ExportModal.jsx';
import { FlowCanvas } from './components/FlowCanvas.jsx';
import { ImportModal } from './components/ImportModal.jsx';
import { SettingsModal } from './components/settings/SettingsModal.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { Toasts, useToasts } from './components/Toast.jsx';
import { TopBar } from './components/TopBar.jsx';
import { TreeMap } from './components/TreeMap.jsx';
import { Welcome } from './components/Welcome.jsx';
import { useChat } from './hooks/useChat.js';
import { useConversations } from './hooks/useConversations.js';
import { findModel, mergeModels, reasoningFor } from './models.js';
import { deleteNode, setActiveLeaf, toggleMcpServer } from './state/mutations.js';
import { createConversation, subtreeIds, tipOf, visiblePath } from './state/tree.js';
import { loadSettings, saveSettings } from './storage/settings.js';

const DOCKED_BRANCH_MAP = '(width > 1150px)';

export default function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const { toasts, toast, dismiss } = useToasts();
  const {
    conversations,
    setConversations,
    ready: conversationsReady,
    loadError: conversationLoadError,
    retryLoad: retryConversationLoad,
    add: addConversations,
    remove: removeConversation,
  } = useConversations(toast);
  const [activeId, setActiveId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Card deletion awaiting confirmation: { convId, nodeId, count }.
  const [pendingDelete, setPendingDelete] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 900);
  const [branchMapDocked, setBranchMapDocked] = useState(window.innerWidth > 1150);
  const [branchMapCollapsed, setBranchMapCollapsed] = useState(false);
  const [branchMapFor, setBranchMapFor] = useState(null);
  // Jump feedback target: { nodeId, seq }. The seq counter forces a restart
  // even when the same node is jumped to twice in a row.
  const [flash, setFlash] = useState(null);
  const flashSeqRef = useRef(0);
  const settingsWarnedRef = useRef(false);

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === activeId) ?? null,
    [conversations, activeId],
  );
  // The active path drives the sidebar branch map and the ‹ i/n › switcher;
  // the canvas itself renders the whole tree and hosts the composer on the
  // active leaf.
  const path = useMemo(
    () => (activeConversation ? visiblePath(activeConversation.nodes, activeConversation.activeLeafId) : []),
    [activeConversation],
  );

  const chat = useChat({
    conversations,
    setConversations,
    settings,
    activeConvId: activeId,
    toast,
  });

  // Latest render values for the canvas-facing callbacks below. Reading
  // through one ref keeps those callbacks identity-stable, so memoized
  // CanvasCards can skip re-renders (typing, streaming, panning) without
  // ever holding a stale handler.
  const latestRef = useRef(null);
  latestRef.current = { activeId, activeConversation, conversations, path, chat };

  useEffect(() => {
    const error = saveSettings(settings);
    if (error && !settingsWarnedRef.current) {
      settingsWarnedRef.current = true;
      toast(error, 'error');
    }
  }, [settings, toast]);

  // Theme resolution: explicit choice wins, otherwise follow the OS.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const theme = settings.appearance.theme || (media.matches ? 'light' : 'dark');
      document.documentElement.dataset.theme = theme;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.appearance.theme]);

  const newChat = useCallback(async () => {
    const conversation = createConversation();
    try {
      await addConversations([conversation]);
    } catch (err) {
      toast(`Unable to create chat: ${err.message}`, 'error');
      return;
    }
    setActiveId(conversation.id);
    chat.setComposerText('');
    chat.clearEditing();
    setSidebarOpen(window.innerWidth > 900);
  }, [addConversations, chat, toast]);

  const deleteConversation = useCallback(
    async (id) => {
      try {
        await removeConversation(id);
      } catch (err) {
        toast(`Unable to delete chat: ${err.message}`, 'error');
        return;
      }
      latestRef.current.chat.stopConversation(id);
      setActiveId((current) => (current === id ? null : current));
    },
    [removeConversation, toast],
  );

  const selectConversation = useCallback(
    (id) => {
      setActiveId(id);
      chat.clearEditing();
    },
    [chat],
  );

  // Marks a block as the current jump target: the canvas highlights the card
  // and pulls it into frame.
  const flashNode = useCallback((nodeId) => {
    flashSeqRef.current += 1;
    setFlash({ nodeId, seq: flashSeqRef.current });
  }, []);

  // Clicking a card makes it the tip of the active path — the composer
  // renders right on it, so continuing (or, when it already has children,
  // forking) is just typing there.
  const jumpTo = useCallback(
    (nodeId) => {
      const { activeId, chat } = latestRef.current;
      if (!activeId) return;
      setConversations((prev) => setActiveLeaf(prev, activeId, nodeId));
      chat.clearEditing();
      if (nodeId) flashNode(nodeId);
    },
    [flashNode, setConversations],
  );

  // Editing re-parents: the composer moves onto the parent card (or the
  // conversation start when rewriting the first message), pre-filled with the
  // old text; sending replaces the message as a new branch.
  const editAt = useCallback(
    (nodeId) => {
      const { activeId, activeConversation, chat } = latestRef.current;
      if (!activeId) return;
      const node = activeConversation?.nodes[nodeId];
      if (!node) return;
      chat.editMessage(nodeId);
      setConversations((prev) => setActiveLeaf(prev, activeId, node.parentId ?? null));
    },
    [setConversations],
  );

  const cancelEdit = useCallback(() => {
    chat.clearEditing();
    chat.setComposerText('');
  }, [chat]);

  const switchBranch = useCallback(
    (nodeId, direction) => {
      const { activeId, conversations, path, chat } = latestRef.current;
      const conv = conversations.find((item) => item.id === activeId);
      const node = conv?.nodes[nodeId];
      if (!conv || !node || node.children.length < 2) return;
      const index = path.findIndex((item) => item.id === nodeId);
      const nextNode = index >= 0 ? path[index + 1] : undefined;
      const current = nextNode ? node.children.indexOf(nextNode.id) : -1;
      const total = node.children.length;
      const target =
        direction < 0
          ? node.children[(current <= 0 ? total : current) - 1]
          : node.children[current < 0 ? 0 : (current + 1) % total];
      setConversations((prev) => setActiveLeaf(prev, conv.id, tipOf(conv.nodes, target)));
      chat.clearEditing();
      flashNode(target);
    },
    [flashNode, setConversations],
  );

  // Per-chat MCP availability: flips one server id in the conversation's
  // disabled list; the chat payload is filtered from it on send.
  const toggleChatMcp = useCallback(
    (serverId) => {
      if (!activeId) return;
      setConversations((prev) => toggleMcpServer(prev, activeId, serverId));
    },
    [activeId],
  );

  // Card deletion: the trash button only asks here — the confirm dialog
  // then removes the card together with everything below it.
  const requestDeleteCard = useCallback(
    (nodeId) => {
      const { activeConversation, chat } = latestRef.current;
      if (!activeConversation) return;
      const node = activeConversation.nodes[nodeId];
      if (!node) return;
      const doomed = subtreeIds(activeConversation.nodes, nodeId);
      if (chat.hasActiveReply(doomed)) {
        toast('Stop any running replies in this branch before deleting it.', 'error');
        return;
      }
      setPendingDelete({ convId: activeConversation.id, nodeId, count: doomed.length });
    },
    [toast],
  );

  const confirmDeleteCard = useCallback(() => {
    if (!pendingDelete) return;
    const { convId, nodeId } = pendingDelete;
    const conv = conversations.find((item) => item.id === convId);
    const doomed = conv ? subtreeIds(conv.nodes, nodeId) : [];
    if (chat.hasActiveReply(doomed)) {
      toast('Stop any running replies in this branch before deleting it.', 'error');
      setPendingDelete(null);
      return;
    }
    setConversations((prev) => deleteNode(prev, convId, nodeId));
    // An edit-in-progress targeting a deleted card loses its subject.
    if (chat.editing && doomed.includes(chat.editing.editedId)) {
      chat.clearEditing();
      chat.setComposerText('');
    }
    setPendingDelete(null);
  }, [chat, conversations, pendingDelete, toast]);

  // Global search result: open the conversation and (for message hits)
  // make the matching card the active tip — the canvas centers and
  // flashes it.
  const openSearchResult = useCallback(
    (convId, nodeId) => {
      setActiveId(convId);
      chat.clearEditing();
      if (nodeId) {
        setConversations((prev) => setActiveLeaf(prev, convId, nodeId));
        flashNode(nodeId);
      }
    },
    [chat, flashNode],
  );

  const importConversations = useCallback(
    async (imported) => {
      await addConversations(imported);
      setActiveId(imported[0].id);
      chat.clearEditing();
      setImportOpen(false);
      toast(`Imported ${imported.length} chat${imported.length === 1 ? '' : 's'}.`);
    },
    [addConversations, chat, toast],
  );

  const setModel = useCallback(
    (modelId) => {
      setSettings((prev) => {
        const model = findModel(prev, modelId);
        const reasoning = model ? reasoningFor(model, prev.models.overrides) : null;
        const effort =
          reasoning?.supported && reasoning.levels.includes(prev.llm.effort)
            ? prev.llm.effort
            : 'off';
        return { ...prev, llm: { ...prev.llm, model: modelId, effort } };
      });
    },
    [],
  );

  const models = useMemo(() => mergeModels(settings), [settings]);
  const currentModel = findModel(settings, settings.llm.model);
  const currentReasoning = currentModel
    ? reasoningFor(currentModel, settings.models.overrides)
    : null;

  const effortOptions = currentReasoning?.supported
    ? [
        { value: 'off', label: 'Reasoning: off' },
        ...currentReasoning.levels.map((level) => ({ value: level, label: `Reasoning: ${level}` })),
      ]
    : [{ value: 'off', label: 'No reasoning' }];

  const effortValue = currentReasoning?.supported
    ? (currentReasoning.levels.includes(settings.llm.effort) ? settings.llm.effort : 'off')
    : 'off';

  const providerReady = Boolean(settings.llm.baseUrl && settings.llm.model);

  useEffect(() => {
    const media = window.matchMedia(DOCKED_BRANCH_MAP);
    const sync = () => setBranchMapDocked(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const showWelcome = !activeConversation;
  const hasBranchMap = Boolean(activeConversation && Object.keys(activeConversation.nodes).length);
  const branchMapOpen = !showWelcome && (branchMapDocked ? !branchMapCollapsed : branchMapFor === activeId);

  const toggleBranchMap = () => {
    if (branchMapDocked) {
      setBranchMapCollapsed((collapsed) => !collapsed);
    } else {
      setBranchMapFor(branchMapOpen ? null : activeId);
    }
  };

  return (
    <div className={`app ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Dismiss sidebar"
          tabIndex={-1}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <Sidebar
        conversations={conversations}
        ready={conversationsReady}
        loadError={conversationLoadError}
        onRetryLoad={retryConversationLoad}
        activeConversation={activeConversation}
        onSelect={selectConversation}
        onNew={newChat}
        onDelete={deleteConversation}
        onOpenSearchResult={openSearchResult}
        onImport={() => setImportOpen(true)}
        onExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main">
        <TopBar
          title={activeConversation?.title ?? 'Workspace'}
          models={models}
          modelValue={settings.llm.model}
          onModelChange={setModel}
          effortOptions={effortOptions}
          effortValue={effortValue}
          onEffortChange={(value) =>
            setSettings((prev) => ({ ...prev, llm: { ...prev.llm, effort: value } }))
          }
          effortDisabled={!currentReasoning?.supported}
          onToggleTheme={() =>
            setSettings((prev) => ({
              ...prev,
              appearance: {
                ...prev.appearance,
                theme: (document.documentElement.dataset.theme ?? 'dark') === 'dark' ? 'light' : 'dark',
              },
            }))
          }
          onOpenSettings={() => setSettingsOpen(true)}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          branchMapOpen={branchMapOpen}
          onToggleBranchMap={showWelcome ? null : toggleBranchMap}
        />

        {showWelcome ? (
          <Welcome
            onNew={newChat}
            canCreateChat={conversationsReady}
            onOpenSettings={() => setSettingsOpen(true)}
            hasProvider={providerReady}
          />
        ) : (
          <div className="workspace">
            <div className="workspace-canvas">
              <FlowCanvas
                conversation={activeConversation}
                streamingNodeIds={chat.streamingNodeIds}
                onStop={chat.stop}
                flash={flash}
                onJump={jumpTo}
                composerText={chat.composerText}
                onComposerText={chat.setComposerText}
                onSend={chat.send}
                composerDisabled={!providerReady}
                editing={chat.editing}
                onClearEdit={cancelEdit}
                mcpServers={settings.mcp.servers}
                mcpDisabledIds={activeConversation.mcpDisabledIds ?? []}
                onToggleMcp={toggleChatMcp}
                onOpenSettings={() => setSettingsOpen(true)}
                onEdit={editAt}
                onRegenerate={chat.regenerate}
                onSwitchBranch={switchBranch}
                onDelete={requestDeleteCard}
                onToast={toast}
              />
            </div>
            <aside
              id="branch-panel"
              className="branch-panel"
              aria-label="Branch map"
              hidden={!branchMapOpen}
            >
              {hasBranchMap ? (
                <TreeMap
                  conversation={activeConversation}
                  streamingNodeIds={chat.streamingNodeIds}
                  onJump={(nodeId) => {
                    setBranchMapFor(null);
                    jumpTo(nodeId);
                  }}
                />
              ) : (
                <div className="tree-map">
                  <h2 className="tree-title">Branches</h2>
                  <p className="tree-hint">Your messages will appear here as the conversation grows.</p>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          setSettings={setSettings}
          toast={toast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {exportOpen && (
        <ExportModal
          conversations={conversations}
          activeId={activeId}
          toast={toast}
          onClose={() => setExportOpen(false)}
        />
      )}

      {importOpen && (
        <ImportModal onClose={() => setImportOpen(false)} onImport={importConversations} />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this card?"
          message={
            pendingDelete.count > 1
              ? `This removes the card and the ${pendingDelete.count - 1} card${
                  pendingDelete.count === 2 ? '' : 's'
                } below it from the tree. There is no undo.`
              : 'This removes the card from the tree. There is no undo.'
          }
          onConfirm={confirmDeleteCard}
          onClose={() => setPendingDelete(null)}
        />
      )}

      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
