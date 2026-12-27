export interface TaskTemplate {
  id: string;
  name: string;
  /** The title of the tasks made from this template is its name. */
  description: string | null;
  defaultPriority: string;
  type: string;
  estimatedHours: number;
  tags: string[];
  createdAt: string;
}

export type NewTemplatePayload = Pick<
  TaskTemplate,
  "name" | "defaultPriority" | "type" | "estimatedHours" | "tags"
> & { description: string };
