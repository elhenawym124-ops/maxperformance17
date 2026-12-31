const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const taskNotificationService = require('../services/taskNotificationService');
const { filterActiveUsersInCompany, isUserActiveInCompany } = require('../utils/activeStaffFilter');

const MAX_LISTED_TASKS = 5;

const countLateTasks = (count) => {
    if (count === 1) return 'مهمة متأخرة';
    if (count === 2) return 'مهمتان متأخرتان';
    return count <= 10 ? `${count} مهام متأخرة` : `${count} مهمة متأخرة`;
};

const listLateTasks = (tasks) => {
    const lines = tasks.slice(0, MAX_LISTED_TASKS).map((task) => {
        const note = task.status === 'IN_REVIEW' ? ' (بانتظار الاعتماد)' : task.status === 'ON_HOLD' ? ' (معلّقة)' : '';
        return `• ${task.title}${note}`;
    });
    if (tasks.length > MAX_LISTED_TASKS) lines.push(`• و${tasks.length - MAX_LISTED_TASKS} غيرها`);
    return lines.join('\n');
};

/**
 * Groups late tasks by person: the ones they still have to do, and the ones they made or follow.
 * An assignee is not chased for work that waits for approval or is on hold.
 */
function groupLateTasksByPerson(tasks) {
    const people = new Map();
    const add = (task, userId, list) => {
        if (!userId) return;
        const key = `${task.companyId}:${userId}`;
        if (!people.has(key)) people.set(key, { companyId: task.companyId, userId, own: [], following: [] });
        people.get(key)[list].push(task);
    };

    for (const task of tasks) {
        if (['PENDING', 'IN_PROGRESS'].includes(task.status)) add(task, task.assignedTo, 'own');
        const followers = new Set([task.createdBy, ...(task.taskWatchers || []).map((watcher) => watcher.userId)]);
        followers.delete(task.assignedTo);
        followers.forEach((userId) => add(task, userId, 'following'));
    }
    return [...people.values()];
}

/** One message per person, however many of their tasks are late. */
async function sendLateTasksSummary({ companyId, userId, own, following }) {
    // A single task of their own keeps the question they can answer with a button.
    if (own.length === 1 && following.length === 0) {
        return taskNotificationService.askTaskExecution({
            companyId,
            taskId: own[0].id,
            actorUserId: userId,
            reason: 'overdue',
            notifyStakeholders: false
        });
    }

    const message = [
        own.length > 0 && `لديك ${countLateTasks(own.length)}:\n${listLateTasks(own)}`,
        following.length > 0 && `${countLateTasks(following.length)} من المهام التي تتابعها:\n${listLateTasks(following)}`
    ].filter(Boolean).join('\n\n');

    const tasks = [...own, ...following];
    const [oldest] = tasks;
    const others = tasks.length - 1;
    const taskTitle = others > 0 ? `${oldest.title} و${others} غيرها` : oldest.title;
    return taskNotificationService.notify({
        companyId,
        taskId: others > 0 ? null : oldest.id,
        userId,
        type: 'task_overdue',
        title: 'ملخص المهام المتأخرة',
        message,
        link: others > 0 ? '/tasks' : `/tasks/${oldest.id}`,
        whatsappData: {
            templateName: 'TASK_OVERDUE',
            contentOverride: `تنبيه {userName} ⚠️\n\n${message}`,
            // A Meta session sends its approved template with these, instead of the text above.
            variables: { ...taskNotificationService.helpers.buildTaskVariables(oldest), taskTitle }
        }
    });
}

/**
 * Start the task deadline checking service
 */
function startTaskDeadlineScheduler() {
    console.log('⏰ [TASK-DEADLINE-CRON] Initializing Task Deadline Cron Service...');

    // Once a day: each extra run repeats every reminder.
    cron.schedule('0 9 * * *', async () => {
        console.log('⏰ [TASK-DEADLINE-CRON] Checking for approaching deadlines...');
        const prisma = getSharedPrismaClient();

        try {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            tomorrow.setHours(23, 59, 59, 999);

            const now = new Date();

            // Statuses subject to approaching-deadline reminders (24-48h window):
            // - PENDING & IN_PROGRESS: assignee actively working; ping assignee and stakeholders.
            // - IN_REVIEW: assignee finished and submitted; notify reviewers/stakeholders only (assignee is done).
            // - ON_HOLD: parked tasks should still alert stakeholders and assignee so they are not forgotten.
            const APPROACHING_DEADLINE_STATUSES = ['PENDING', 'IN_PROGRESS', 'IN_REVIEW', 'ON_HOLD'];

            // Statuses that count as late once the due date has passed.
            const OVERDUE_STATUSES = ['PENDING', 'IN_PROGRESS', 'IN_REVIEW', 'ON_HOLD'];

            // Fetch tasks that are:
            // 1. In active / pending review / on-hold status
            // 2. Due within the next 24-48 hours
            const tasks = await prisma.task.findMany({
                where: {
                    status: { in: APPROACHING_DEADLINE_STATUSES },
                    dueDate: {
                        gt: now,
                        lte: tomorrow
                    }
                },
                include: {
                    assignee: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            phone: true
                        }
                    },
                    taskWatchers: { select: { userId: true } }
                }
            });

            console.log(`⏰ [TASK-DEADLINE-CRON] Found ${tasks.length} tasks approaching deadline.`);

            for (const task of tasks) {
                const isReview = task.status === 'IN_REVIEW';
                const isOnHold = task.status === 'ON_HOLD';

                // For PENDING, IN_PROGRESS, and ON_HOLD: remind assignee if present and active
                if (task.assignedTo && !isReview && await isUserActiveInCompany(prisma, task.companyId, task.assignedTo)) {
                    await taskNotificationService.notify({
                        companyId: task.companyId,
                        taskId: task.id,
                        userId: task.assignedTo,
                        type: 'deadline_approaching',
                        title: isOnHold ? 'تنبيه: اقتراب موعد استحقاق مهمة معلّقة' : 'تنبيه: اقتراب موعد التسليم',
                        message: isOnHold
                            ? `المهمة المعلّقة "${task.title}" تقترب من موعد استحقاقها (${new Date(task.dueDate).toLocaleDateString('ar-EG')})`
                            : `المهمة "${task.title}" تقترب من موعد استحقاقها (${new Date(task.dueDate).toLocaleDateString('ar-EG')})`,
                        whatsappData: {
                            templateName: 'TASK_DEADLINE_REMINDER',
                            taskTitle: task.title,
                            variables: {
                                ...taskNotificationService.helpers.buildTaskVariables(task),
                                dueDate: new Date(task.dueDate).toLocaleDateString('ar-EG')
                            }
                        },
                        actorUserId: task.assignedTo,
                        logActivity: true,
                        activityDescription: 'تم إرسال تذكير واتساب باقتراب موعد التسليم'
                    });
                }

                // Notify reviewers / stakeholders
                const stakeholderTitle = isReview
                    ? 'تنبيه: اقتراب موعد اعتماد مهمة قيد المراجعة'
                    : isOnHold
                        ? 'تنبيه: مهمة معلّقة تقترب من موعدها'
                        : 'تنبيه: اقتراب موعد تسليم مهمة';

                const stakeholderMsg = isReview
                    ? `المهمة "${task.title}" بانتظار الاعتماد وتقترب من موعد استحقاقها (${new Date(task.dueDate).toLocaleDateString('ar-EG')})`
                    : isOnHold
                        ? `المهمة المعلّقة "${task.title}" تقترب من موعد استحقاقها (${new Date(task.dueDate).toLocaleDateString('ar-EG')})`
                        : `المهمة "${task.title}" تقترب من موعد استحقاقها (${new Date(task.dueDate).toLocaleDateString('ar-EG')})`;

                await taskNotificationService.notifyTaskStakeholders({
                    companyId: task.companyId,
                    task,
                    actorUserId: task.assignedTo || task.createdBy,
                    type: 'deadline_approaching',
                    title: stakeholderTitle,
                    message: stakeholderMsg,
                    includeAssignee: false,
                    includeCreator: true,
                    includeWatchers: true,
                    whatsappData: {
                        templateName: 'TASK_DEADLINE_REMINDER',
                        taskTitle: task.title,
                        variables: taskNotificationService.helpers.buildTaskVariables(task)
                    },
                    logActivity: true,
                    activityDescription: 'تم إرسال تذكير واتساب للمراقبين باقتراب موعد التسليم'
                });
            }

            const overdueTasks = await prisma.task.findMany({
                where: {
                    status: { in: OVERDUE_STATUSES },
                    dueDate: {
                        lt: now
                    }
                },
                include: { taskWatchers: { select: { userId: true } } },
                orderBy: { dueDate: 'asc' }
            });
            const people = groupLateTasksByPerson(overdueTasks);
            const activeByCompany = new Map();
            const activePeople = [];
            for (const person of people) {
                let activeSet = activeByCompany.get(person.companyId);
                if (!activeSet) {
                    const companyUserIds = people
                        .filter((p) => p.companyId === person.companyId)
                        .map((p) => p.userId);
                    activeSet = await filterActiveUsersInCompany(prisma, person.companyId, companyUserIds);
                    activeByCompany.set(person.companyId, activeSet);
                }
                if (activeSet.has(String(person.userId))) {
                    activePeople.push(person);
                }
            }

            console.log(`⏰ [TASK-DEADLINE-CRON] Found ${overdueTasks.length} overdue tasks for ${activePeople.length} active people.`);

            for (const person of activePeople) {
                await sendLateTasksSummary(person);
            }

            console.log('✅ [TASK-DEADLINE-CRON] Finished processing deadline notifications.');

        } catch (error) {
            console.error('❌ [TASK-DEADLINE-CRON] Error in task deadline cron:', error);
        }
    }, { timezone: 'Africa/Cairo' });

    console.log('✅ [TASK-DEADLINE-CRON] Task deadline scheduler started (runs daily at 9:00 AM)');
}

module.exports = { startTaskDeadlineScheduler, groupLateTasksByPerson, sendLateTasksSummary };
