import { useState } from 'react';

import { discoverModels } from '../../api/client.js';
import { LEVEL_CANDIDATES, findModel, mergeModels, reasoningFor } from '../../models.js';
import { IconEye, IconEyeOff, IconSpinner } from '../Icons.jsx';
import { Select } from '../Select.jsx';

export function ModelsTab({ settings, setSettings, toast }) {
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [customId, setCustomId] = useState('');

  const models = mergeModels(settings);
  const currentModel = findModel(settings, settings.llm.model);
  const currentReasoning = currentModel
    ? reasoningFor(currentModel, settings.models.overrides)
    : null;

  const patchLlm = (patch) =>
    setSettings((prev) => ({ ...prev, llm: { ...prev.llm, ...patch } }));

  const patchOverride = (modelId, patch) =>
    setSettings((prev) => {
      const model = mergeModels(prev).find((item) => item.id === modelId);
      const current = reasoningFor(model, prev.models.overrides);
      return {
        ...prev,
        models: {
          ...prev.models,
          overrides: {
            ...prev.models.overrides,
            [modelId]: { supported: current.supported, levels: current.levels, defaultEffort: current.defaultEffort, ...patch },
          },
        },
      };
    });

  const fetchModels = async () => {
    if (!settings.llm.baseUrl) {
      toast('Enter a base URL first.', 'error');
      return;
    }
    setFetching(true);
    try {
      const { models: discovered } = await discoverModels({
        baseUrl: settings.llm.baseUrl,
        apiKey: settings.llm.apiKey,
      });
      setSettings((prev) => ({
        ...prev,
        models: { ...prev.models, discovered },
        llm: {
          ...prev.llm,
          model: discovered.some((model) => model.id === prev.llm.model)
            ? prev.llm.model
            : discovered[0]?.id ?? prev.llm.model,
        },
      }));
      toast(`Fetched ${discovered.length} models.`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setFetching(false);
    }
  };

  const addCustomModel = () => {
    const id = customId.trim();
    if (!id) return;
    if (models.some((model) => model.id === id)) {
      toast('That model already exists.', 'error');
      return;
    }
    setSettings((prev) => ({
      ...prev,
      models: { ...prev.models, custom: [...prev.models.custom, { id, displayName: id }] },
      llm: prev.llm.model ? prev.llm : { ...prev.llm, model: id },
    }));
    setCustomId('');
  };

  return (
    <div className="settings-body">
      <section className="settings-section">
        <h3>Provider</h3>
        <div className="field">
          <label htmlFor="baseUrl">Base URL</label>
          <input
            id="baseUrl"
            type="text"
            spellCheck={false}
            placeholder="https://api.openai.com/v1"
            value={settings.llm.baseUrl}
            onChange={(event) => patchLlm({ baseUrl: event.target.value.trim() })}
          />
          <p className="field-hint">Any OpenAI-compatible endpoint that serves /chat/completions and /models.</p>
        </div>
        <div className="field">
          <label htmlFor="apiKey">API key</label>
          <div className="input-affix">
            <input
              id="apiKey"
              type={apiKeyVisible ? 'text' : 'password'}
              spellCheck={false}
              placeholder="sk-…"
              value={settings.llm.apiKey}
              onChange={(event) => patchLlm({ apiKey: event.target.value })}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setApiKeyVisible(!apiKeyVisible)}
              aria-label={apiKeyVisible ? 'Hide API key' : 'Show API key'}
            >
              {apiKeyVisible ? <IconEyeOff size={15} /> : <IconEye size={15} />}
            </button>
          </div>
          <p className="field-hint">Stored only in this browser's localStorage and sent with each request.</p>
        </div>
        <div className="field-row">
          <button type="button" className="btn btn-primary" onClick={fetchModels} disabled={fetching}>
            {fetching ? <IconSpinner size={14} /> : null}
            {fetching ? 'Fetching…' : 'Connect & fetch models'}
          </button>
          {settings.models.discovered.length > 0 && (
            <span className="field-hint">{settings.models.discovered.length} models discovered</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="systemPrompt">System prompt</label>
          <textarea
            id="systemPrompt"
            rows={3}
            placeholder="Optional instructions applied to every conversation"
            value={settings.llm.systemPrompt}
            onChange={(event) => patchLlm({ systemPrompt: event.target.value })}
          />
          <p className="field-hint">Added after a short built-in prompt (formatting rules, e.g. math delimiters) that every conversation receives.</p>
        </div>
      </section>

      <section className="settings-section">
        <h3>Models</h3>
        <div className="field-row">
          <div className="field grow">
            <label htmlFor="defaultModel">Default model</label>
            <Select
              value={settings.llm.model ?? ''}
              options={[
                { value: '', label: 'Not selected' },
                ...models.map((model) => ({ value: model.id, label: model.displayName || model.id })),
              ]}
              onChange={(value) =>
                setSettings((prev) => ({
                  ...prev,
                  llm: { ...prev.llm, model: value },
                }))}
            />
          </div>
          <div className="field">
            <label htmlFor="defaultEffort">Default effort</label>
            <Select
              value={settings.llm.effort ?? 'off'}
              options={
                currentReasoning?.supported
                  ? [{ value: 'off', label: 'Off' }, ...currentReasoning.levels.map((level) => ({ value: level, label: level }))]
                  : [{ value: 'off', label: 'Off' }]
              }
              disabled={!currentReasoning?.supported}
              onChange={(value) => patchLlm({ effort: value })}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="customModel">Add a custom model</label>
          <div className="input-affix">
            <input
              id="customModel"
              type="text"
              spellCheck={false}
              placeholder="provider/model-id"
              value={customId}
              onChange={(event) => setCustomId(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addCustomModel();
              }}
            />
            <button type="button" className="btn btn-ghost" onClick={addCustomModel}>Add</button>
          </div>
        </div>

        {models.length === 0 ? (
          <p className="empty-note">No models yet. Fetch them from the provider, or add one manually above.</p>
        ) : (
          <div className="model-rows">
            {models.map((model) => (
              <ModelRow key={model.id} model={model} settings={settings} patchOverride={patchOverride} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ModelRow({ model, settings, patchOverride }) {
  const reasoning = reasoningFor(model, settings.models.overrides);
  const isOverride = Boolean(settings.models.overrides[model.id]);
  const isCurrent = settings.llm.model === model.id;

  const toggleLevel = (level) => {
    const levels = reasoning.levels.includes(level)
      ? reasoning.levels.filter((item) => item !== level)
      : [...reasoning.levels, level];
    patchOverride(model.id, { levels });
  };

  return (
    <div className={`model-row ${isCurrent ? 'model-row-current' : ''}`}>
      <div className="model-row-head">
        <span className="model-id" title={model.id}>{model.id}</span>
        {isCurrent && <span className="tag tag-accent">default</span>}
        {settings.models.custom.some((item) => item.id === model.id) && (
          <span className="tag">custom</span>
        )}
        {model.contextLength && (
          <span className="tag tag-muted">{Math.round(model.contextLength / 1000)}k ctx</span>
        )}
      </div>
      <div className="model-row-config">
        <label className={`switch ${reasoning.supported ? 'on' : ''}`}>
          <input
            type="checkbox"
            checked={reasoning.supported}
            onChange={() => patchOverride(model.id, { supported: !reasoning.supported })}
          />
          <span className="switch-track" />
          <span className="switch-label">reasoning</span>
        </label>
        {reasoning.supported && (
          <div className="level-chips">
            {LEVEL_CANDIDATES.map((level) => (
              <button
                key={level}
                type="button"
                className={`chip ${reasoning.levels.includes(level) ? 'chip-active' : ''}`}
                onClick={() => toggleLevel(level)}
              >
                {level}
              </button>
            ))}
            {reasoning.levels
              .filter((level) => !LEVEL_CANDIDATES.includes(level))
              .map((level) => (
                <button key={level} type="button" className="chip chip-active" onClick={() => toggleLevel(level)}>
                  {level}
                </button>
              ))}
            {!isOverride && <span className="field-hint inline">auto-detected — edit to pin</span>}
          </div>
        )}
      </div>
    </div>
  );
}
