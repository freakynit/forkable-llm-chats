import {
  IconBranch,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconSettings,
} from './Icons.jsx';

export function Welcome({ onNew, onOpenSettings, hasProvider, canCreateChat = true }) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-overview">
          <div className="welcome-intro">
            <h2>One prompt.<br /><em>Many directions.</em></h2>
            <p className="welcome-lead">
              A chat canvas for exploring alternatives. Continue from any
              message and keep every version in the same conversation.
            </p>
            <div className="welcome-actions">
              <button
                type="button"
                className={`btn ${hasProvider ? 'btn-primary' : 'btn-ghost'}`}
                disabled={!canCreateChat}
                onClick={onNew}
              >
                <IconPlus size={16} /> New chat
              </button>
              <button
                type="button"
                className={`btn ${hasProvider ? 'btn-ghost' : 'btn-primary'}`}
                onClick={onOpenSettings}
              >
                <IconSettings size={16} /> {hasProvider ? 'Settings' : 'Connect provider'}
              </button>
            </div>
            {!hasProvider && (
              <p className="welcome-note">
                Connect an OpenAI-compatible provider and choose a model to start chatting.
              </p>
            )}
          </div>
          <img
            className="welcome-art"
            src="/branching-terrain.jpg"
            width={1024}
            height={1024}
            alt="An orange trail splitting into two routes on a green topographic map"
          />
        </div>
        <ul className="welcome-hints">
          <li>
            <IconBranch size={17} />
            <div><strong>Fork a conversation</strong>Click any card to write your next message there.</div>
          </li>
          <li>
            <IconEdit size={17} />
            <div><strong>Revise a prompt</strong>Edit and resend a message to create a separate branch.</div>
          </li>
          <li>
            <IconRefresh size={17} />
            <div><strong>Compare replies</strong>Regenerate an answer, then use the card arrows to switch branches.</div>
          </li>
        </ul>
      </div>
    </div>
  );
}
