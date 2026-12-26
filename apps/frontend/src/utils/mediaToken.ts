let mediaToken = "";

/** Signs chat media links. Comes with the signed-in user from /auth/me. */
export const setMediaToken = (token?: string | null) => {
  mediaToken = token || "";
};

export const getMediaToken = () => mediaToken;
