import { companyApi } from "./companyApi";
import { apiClient } from "./apiClient";

/**
 * Comment Service
 * Handles Facebook comments and posts management
 * Uses standardized apiClient for all requests
 */

const services = new Map();

class CommentService {
  static api = apiClient;

  /** The same service for the pages and posts of one company; without one, of the open company. */
  static in(companyId) {
    if (!companyId) return CommentService;
    let service = services.get(companyId);
    if (!service) {
      service = class extends CommentService {
        static api = companyApi(companyId);
      };
      services.set(companyId, service);
    }
    return service;
  }

  // NEW: Get comments for a specific post
  static async getCommentsByPostId(postId, filters = {}) {
    try {
      const response = await this.api.get(
        `/comments/facebook-posts/${postId}/comments`,
        {
          params: filters,
        },
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to fetch comments",
      );
    }
  }

  // Update a Facebook comment response
  static async updateFacebookComment(id, responseText) {
    try {
      const response = await this.api.put(
        `/comments/facebook-comments/${id}`,
        {
          response: responseText,
        },
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to update comment",
      );
    }
  }

  // NEW: Set response method for a post
  static async setPostResponseMethod(postId, settings) {
    try {
      const response = await this.api.post(
        `/comments/facebook-posts/${postId}/response-method`,
        settings,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to set post response method",
      );
    }
  }

  // NEW: Get response method for a post
  static async getPostResponseMethod(postId) {
    try {
      const response = await this.api.get(
        `/comments/facebook-posts/${postId}/response-method`,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to get post response method",
      );
    }
  }

  // NEW: Apply response method to all pending comments of a post
  static async applyPostResponseMethod(postId) {
    try {
      const response = await this.api.post(
        `/comments/facebook-posts/${postId}/apply-response-method`,
        {},
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to apply post response method",
      );
    }
  }

  /** mode: "public" (under the comment), "private" (in Messenger) or "both". Resolves with { data, privateOk, warning }. */
  static async sendManualResponseToFacebook(id, responseText, mode = "both") {
    try {
      const response = await this.api.post(
        `/comments/facebook-comments/${id}/send-response`,
        {
          response: responseText,
          mode,
        },
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to send response to Facebook",
      );
    }
  }

  /** Hides a comment on Facebook, or shows it again. Resolves with { data } = the comment. */
  static async setCommentHidden(id, hidden) {
    try {
      const response = await this.api.post(`/comments/facebook-comments/${id}/visibility`, { hidden });
      return response.data;
    } catch (error) {
      throw new Error(error.response?.data?.error || "Failed to change the comment");
    }
  }

  /** { autoFilterEnabled, negativeKeywords (comma or line separated), negativeCommentAction: "hide" | "delete" } */
  static async getPageFilterSettings(pageId) {
    try {
      const response = await this.api.get(`/comments/filter-settings/page/${pageId}`);
      return response.data;
    } catch (error) {
      throw new Error(error.response?.data?.error || "Failed to fetch filter settings");
    }
  }

  static async setPageFilterSettings(pageId, settings) {
    try {
      const response = await this.api.put(`/comments/filter-settings/page/${pageId}`, settings);
      return response.data;
    } catch (error) {
      throw new Error(error.response?.data?.error || "Failed to save filter settings");
    }
  }

  // Delete a Facebook comment
  static async deleteFacebookComment(id) {
    try {
      const response = await this.api.delete(
        `/comments/facebook-comments/${id}`,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to delete comment",
      );
    }
  }

  // Bulk delete Facebook comments
  static async bulkDeleteFacebookComments(ids) {
    try {
      const response = await this.api.delete("/comments/facebook-comments", {
        data: { ids },
      });
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to delete comments",
      );
    }
  }

  // NEW: Get all Facebook pages
  static async getFacebookPages() {
    try {
      const response = await this.api.get("/comments/facebook-pages");
      return response.data;
    } catch (error) {
      throw Object.assign(new Error(error.response?.data?.error || "Failed to fetch pages"), { status: error.response?.status });
    }
  }

  // NEW: Get posts by page ID
  static async getPostsByPageId(pageId) {
    try {
      const response = await this.api.get(
        `/comments/facebook-pages/${pageId}/posts`,
      );
      return response.data;
    } catch (error) {
      throw new Error(error.response?.data?.error || "Failed to fetch posts");
    }
  }

  // NEW: Set page response method
  static async setPageResponseMethod(pageId, settings) {
    try {
      const response = await this.api.post(
        `/comments/facebook-pages/${pageId}/response-method`,
        settings,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to set page response method",
      );
    }
  }

  // NEW: Get page response method
  static async getPageResponseMethod(pageId) {
    try {
      const response = await this.api.get(
        `/comments/facebook-pages/${pageId}/response-method`,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        error.response?.data?.error || "Failed to get page response method",
      );
    }
  }

  // 🔄 Sync posts for a Facebook page (fire-and-forget)
  static async syncPagePosts(pageId) {
    try {
      const response = await this.api.post(`/facebook/posts/sync`, { pageId });
      return response.data;
    } catch (error) {
      return { success: false, error: error.response?.data?.error || "Sync failed" };
    }
  }

}

export default CommentService;
