import React from "react";
import { FacebookInbox } from "../facebook-inbox/FacebookInbox";

/** The Messenger inbox with all its tools, for the Instagram chats. */
const InstagramInbox: React.FC = () => <FacebookInbox channel="INSTAGRAM" platform="instagram" inboxPath="/instagram-inbox" />;

export default InstagramInbox;
