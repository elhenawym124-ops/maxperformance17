import React from 'react';
import PostsManagement from '@/pages/comments/PostsManagement';

/** Embedded Facebook/Instagram comments workspace (same behaviour as Wave-0). */
export const InboxCommentsPane: React.FC = () => (
  <div className="mp-inbox__pane-host">
    <PostsManagement embedded />
  </div>
);

export default InboxCommentsPane;
