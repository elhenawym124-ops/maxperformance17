export interface TicketSender {
  id: number;
  first_name: string;
  last_name: string;
  role_name: string;
}

export interface TicketUser {
  id: number;
  name: string;
  first_name: string;
  last_name: string;
  role: {
    name: string;
  };
}

export interface TicketMessage {
  id: number;
  ticket_id: number;
  message: string;
  content: string;
  sender_name: string;
  created_at: string;
  is_client_message: number;
  is_comment: number;
  sender?: TicketSender;
  user?: TicketUser;
}

export interface TicketLog {
  id?: number;
  description?: string | { ar?: string };
  created_at: string;
  user?: {
    full_name?: string;
  };
}

export interface TicketDetailsData {
  id: number;
  description: string;
  content: string;
  status: number;
  rate?: number | null;
  created_at: string;
  messages: TicketMessage[];
  logs?: TicketLog[];
}

export const getStatusText = (status: number): string => {
  switch (status) {
    case 0:
      return "جديد";
    case 1:
      return "قيد المعالجة";
    case 2:
      return "مغلق";
    default:
      return "غير معروف";
  }
};

export const getStatusColor = (status: number): string => {
  switch (status) {
    case 0:
      return "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning";
    case 1:
      return "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary";
    case 2:
      return "bg-success/10 text-success dark:bg-success/15 dark:text-success";
    default:
      return "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground";
  }
};

export const formatDate = (dateString: string): string => {
  try {
    return new Date(dateString).toLocaleString("ar-EG", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateString;
  }
};
