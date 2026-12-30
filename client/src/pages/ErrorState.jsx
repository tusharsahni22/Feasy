import { AlertTriangle, RefreshCw } from 'lucide-react';
import EmptyState from '../components/ui/EmptyState.jsx';
import Button from '../components/ui/Button.jsx';

/* Desktop API-failure state: never an infinite spinner or a false
   "no data" empty state. Always offers a retry. */
export default function ErrorState({ title = 'Couldn’t load this', error, onRetry }) {
  return (
    <div className="error-state" role="alert">
      <EmptyState
        icon={AlertTriangle}
        title={title}
        hint={error?.message || 'Something went wrong while loading. Check your connection and try again.'}
        action={
          onRetry ? (
            <Button variant="primary" icon={RefreshCw} onClick={() => onRetry()}>
              Retry
            </Button>
          ) : null
        }
      />
    </div>
  );
}
