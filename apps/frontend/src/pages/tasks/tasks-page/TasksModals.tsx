import React from "react";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { CategoryModal } from "../components/CategoryModal";
import { EditCategoryModal } from "../components/EditCategoryModal";
import { CreateGoalModal } from "../components/CreateGoalModal";
import { CreateTaskModal } from "../components/CreateTaskModal";
import { TaskDetailsModal } from "../components/TaskDetailsModal";
import { EditTaskModal } from "../components/EditTaskModal";
import { DeliveryGateModal } from "../components/DeliveryGateModal";
import { CreateProjectModal } from "../components/CreateProjectModal";
import { ProjectDetailsModal } from "../components/ProjectDetailsModal";
import { EditProjectModal } from "../components/EditProjectModal";
import { FilterSidebar } from "../components/FilterSidebar";
import {
  getStatusColor,
  getStatusText,
  getPriorityColor,
  getPriorityText,
  isOverdue,
} from "./helpers";
import type { useTasksPageController } from "./useTasksPageController";

interface TasksModalsProps {
  controller: ReturnType<typeof useTasksPageController>;
}

export const TasksModals: React.FC<TasksModalsProps> = ({ controller }) => {
  const {
    work,
    isMultiCompany,
    canDeleteTask,
    lookupsFor,
    filterProjects,
    filterCategories,
    createTaskCompanyId,
    handleCreateTaskCompanyChange,
    createProjectCompanyId,
    handleCreateProjectCompanyChange,
    createGoalCompanyId,
    handleCreateGoalCompanyChange,
    showCategoryModal,
    setShowCategoryModal,
    newCategory,
    setNewCategory,
    createCategory,
    editingCategory,
    setEditingCategory,
    updateCategory,
    showCreateGoalModal,
    setShowCreateGoalModal,
    fetchGoals,
    users,
    showCreateTaskModal,
    setShowCreateTaskModal,
    newTask,
    setNewTask,
    createTask,
    showTemplateSelector,
    setShowTemplateSelector,
    applyTemplate,
    recurringConfig,
    setRecurringConfig,
    showTaskModal,
    setShowTaskModal,
    selectedTask,
    formatDate,
    updateTaskStatus,
    deleteTask,
    setSelectedTask,
    setEditingTask,
    setShowEditTaskModal,
    fetchTasks,
    showEditTaskModal,
    closeEditModal,
    editingTask,
    updateTask,
    showCreateProjectModal,
    setShowCreateProjectModal,
    newProject,
    setNewProject,
    createProject,
    showProjectModal,
    setShowProjectModal,
    selectedProject,
    formatPrice,
    deleteProject,
    setEditingProject,
    showEditProjectModal,
    setShowEditProjectModal,
    editingProject,
    updateProject,
    showFilterSidebar,
    setShowFilterSidebar,
    filters,
    setFilters,
    confirmState,
    setConfirmState,
    taskGate,
  } = controller;

  const createTaskLookups = lookupsFor(createTaskCompanyId);
  const editTaskLookups = lookupsFor(editingTask?.companyId);
  const selectedTaskLookups = lookupsFor(selectedTask?.companyId);
  const createProjectLookups = lookupsFor(createProjectCompanyId);
  const createGoalLookups = lookupsFor(createGoalCompanyId);
  const modalCompanies = isMultiCompany ? work.shown : undefined;

  return (
    <>
      {taskGate.deliveryGateTask && (
        <DeliveryGateModal
          isOpen
          onClose={() => taskGate.setDeliveryGateTask(null)}
          task={taskGate.deliveryGateTask}
          onSubmit={taskGate.handleDeliverySubmit}
          isSubmitting={taskGate.isSubmittingGate}
        />
      )}

      {showCategoryModal && (
        <CategoryModal
          show={showCategoryModal}
          onClose={() => setShowCategoryModal(false)}
          newCategory={newCategory}
          setNewCategory={setNewCategory}
          createCategory={createCategory}
        />
      )}

      {Boolean(editingCategory) && (
        <EditCategoryModal
          category={editingCategory}
          setEditingCategory={setEditingCategory}
          updateCategory={updateCategory}
        />
      )}

      {showCreateGoalModal && (
        <CreateGoalModal
          isOpen={showCreateGoalModal}
          onClose={() => setShowCreateGoalModal(false)}
          onGoalCreated={fetchGoals}
          users={createGoalLookups.users}
          projects={createGoalLookups.projects}
          companies={modalCompanies}
          companyId={createGoalCompanyId}
          onCompanyChange={handleCreateGoalCompanyChange}
        />
      )}

      {showCreateTaskModal && (
        <CreateTaskModal
          showCreateTaskModal={showCreateTaskModal}
          setShowCreateTaskModal={setShowCreateTaskModal}
          newTask={newTask}
          setNewTask={setNewTask}
          createTask={createTask}
          showTemplateSelector={showTemplateSelector}
          setShowTemplateSelector={setShowTemplateSelector}
          templates={createTaskLookups.templates}
          applyTemplate={applyTemplate}
          projects={createTaskLookups.projects}
          goals={createTaskLookups.goals}
          categories={createTaskLookups.categories}
          users={createTaskLookups.users}
          recurringConfig={recurringConfig}
          setRecurringConfig={setRecurringConfig}
          companies={modalCompanies}
          companyId={createTaskCompanyId}
          onCompanyChange={handleCreateTaskCompanyChange}
        />
      )}

      {showTaskModal && Boolean(selectedTask) && (
        <TaskDetailsModal
          show={showTaskModal}
          onClose={() => setShowTaskModal(false)}
          task={selectedTask}
          users={selectedTaskLookups.users}
          getStatusColor={getStatusColor}
          getStatusText={getStatusText}
          getPriorityColor={getPriorityColor}
          getPriorityText={getPriorityText}
          isOverdue={isOverdue}
          formatDate={formatDate}
          updateTaskStatus={updateTaskStatus}
          deleteTask={deleteTask}
          canDelete={selectedTask ? canDeleteTask(selectedTask) : false}
          setSelectedTask={setSelectedTask}
          setEditingTask={setEditingTask}
          setShowEditTaskModal={setShowEditTaskModal}
          fetchTasks={fetchTasks}
          buildApiUrl={buildApiUrl}
        />
      )}

      {showEditTaskModal && Boolean(editingTask) && (
        <EditTaskModal
          show={showEditTaskModal}
          onClose={closeEditModal}
          task={editingTask}
          setEditingTask={setEditingTask}
          updateTask={updateTask}
          projects={editTaskLookups.projects}
          goals={editTaskLookups.goals}
          categories={editTaskLookups.categories}
          users={editTaskLookups.users}
        />
      )}

      {showCreateProjectModal && (
        <CreateProjectModal
          show={showCreateProjectModal}
          onClose={() => setShowCreateProjectModal(false)}
          newProject={newProject}
          setNewProject={setNewProject}
          createProject={createProject}
          users={createProjectLookups.users}
          companies={modalCompanies}
          companyId={createProjectCompanyId}
          onCompanyChange={handleCreateProjectCompanyChange}
        />
      )}

      {showProjectModal && Boolean(selectedProject) && (
        <ProjectDetailsModal
          show={showProjectModal}
          onClose={() => setShowProjectModal(false)}
          project={selectedProject}
          getPriorityColor={getPriorityColor}
          getPriorityText={getPriorityText}
          formatPrice={formatPrice}
          formatDate={formatDate}
          deleteProject={deleteProject}
          setEditingProject={setEditingProject}
          setShowEditProjectModal={setShowEditProjectModal}
        />
      )}

      {showEditProjectModal && Boolean(editingProject) && (
        <EditProjectModal
          show={showEditProjectModal}
          onClose={() => setShowEditProjectModal(false)}
          project={editingProject}
          setEditingProject={setEditingProject}
          updateProject={updateProject}
        />
      )}

      {showFilterSidebar && (
        <FilterSidebar
          show={showFilterSidebar}
          onClose={() => setShowFilterSidebar(false)}
          filters={filters}
          setFilters={setFilters}
          projects={filterProjects}
          categories={filterCategories}
          users={users}
        />
      )}

      {confirmState.show && (
        <AlertDialog
          open={confirmState.show}
          onOpenChange={(open) => {
            if (!open) {
              setConfirmState({ show: false, message: "", onConfirm: () => {} });
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmState.message}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive"
                onClick={() => {
                  confirmState.onConfirm();
                  setConfirmState({ show: false, message: "", onConfirm: () => {} });
                }}
              >
                تأكيد الحذف
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
};
