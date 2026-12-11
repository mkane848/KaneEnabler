import { GAMES, toolsForGame } from '@mtg/ui';

/**
 * The tool list comes from @mtg/ui's platform registry, the same one the nav
 * reads, so a tool's name and link can't differ between the two. Each href is
 * a same-origin subpath of the combined platform site
 * (scripts/build-platform.mjs); every tool is still its own
 * independently-versioned app in source.
 */
export default function Landing() {
  return (
    <main className="mtg-page-main">
      <h1 className="mtg-page-title">Trading card game tools</h1>
      <p className="mtg-page-subtitle">
        Pick a tool to get started. One account works across all of them.
      </p>

      {GAMES.map((game) => (
        <section key={game.id} className="tool-section" aria-labelledby={`game-${game.id}`}>
          <h2 id={`game-${game.id}`} className="mtg-heading tool-section-title">
            {game.label}
          </h2>
          <div className="tool-grid">
            {toolsForGame(game.id).map((tool) => (
              <a key={tool.id} className="mtg-card mtg-card-pad-lg tool-card" href={tool.href}>
                <span className="tool-tagline">{tool.summary}</span>
                <h3 className="tool-name">{tool.name}</h3>
                <p className="tool-description">{tool.description}</p>
                <span className="tool-cta">Open →</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
