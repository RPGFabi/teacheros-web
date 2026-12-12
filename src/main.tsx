import React from 'react';
import ReactDOM from 'react-dom/client';
import Root from './Root';
import { DesignProvider } from './design/DesignProvider';
import '@hoelzle/react-ui/tokens.css';
import './design/tokens.css';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DesignProvider>
      <Root />
    </DesignProvider>
  </React.StrictMode>
);
