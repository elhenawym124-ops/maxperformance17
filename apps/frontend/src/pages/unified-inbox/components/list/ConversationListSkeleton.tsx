import React from 'react';

interface ConversationListSkeletonProps {
  rows?: number;
}

export const ConversationListSkeleton: React.FC<
  ConversationListSkeletonProps
> = ({ rows = 6 }) => (
  <div className="mp-list-skeleton" aria-hidden="true">
    {Array.from({ length: rows }, (_, index) => (
      <div className="mp-list-skeleton__row" key={index}>
        <span className="mp-skeleton mp-list-skeleton__avatar" />
        <span className="mp-list-skeleton__lines">
          <span className="mp-skeleton mp-list-skeleton__line" />
          <span className="mp-skeleton mp-list-skeleton__line mp-list-skeleton__line--short" />
        </span>
      </div>
    ))}
  </div>
);

export default ConversationListSkeleton;
