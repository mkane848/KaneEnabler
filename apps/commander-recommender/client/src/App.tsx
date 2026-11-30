import { useEffect } from 'react';
import { NavBar, SiteFooter } from '@mtg/ui';
import { AccountMenu } from '@mtg/profile';
import { CardListUpload } from './components/CardListUpload';
import { DeckValidityPanel } from './components/DeckValidityPanel';
import { RecommendationResults } from './components/RecommendationResults';
import { AboutDialog } from './components/AboutDialog';
import { wakeServer } from './api/client';

function App() {
  // Start waking the API immediately, so a sleeping free instance is usually
  // up by the time anyone finishes pasting a list.
  useEffect(wakeServer, []);

  return (
    <div className="mtg-page">
      <NavBar current="recommender" accountSlot={<AccountMenu />} />

      <main className="mtg-page-main app-main">
        <header className="app-header">
          <p className="app-tagline">Commander? I Hardly Know &rsquo;Er</p>
          <h1 className="mtg-page-title app-title">Find the Commander hiding in your collection</h1>
          <p className="mtg-page-subtitle">
            Paste or upload a card list. We'll look for synergies across it and suggest legal
            Commanders, with the reasoning behind each one.
          </p>
        </header>

        <CardListUpload />
        <DeckValidityPanel />
        <RecommendationResults />
      </main>

      <SiteFooter
        about={
          <AboutDialog>
            <button type="button" className="mtg-footer-link">
              About the Commander Recommender
            </button>
          </AboutDialog>
        }
        version={__APP_VERSION__}
      >
        <p>Suggestions are a heuristic, not a model of how a deck actually plays.</p>
      </SiteFooter>
    </div>
  );
}

export default App;
