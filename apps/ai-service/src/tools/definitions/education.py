from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field, model_validator

from src.pipeline.agent_scope import asking_user
from src.tools import education_tools
from src.tools.facts import ToolFacts


class InfoInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    response_format: str = Field(
        default="concise",
        description=(
            "concise (افتراضي) = جدول المستويات والسن والسعر — كافي لأي سؤال عن الأسعار أو الأعمار أو المواعيد. "
            "detailed = تفاصيل الباقات والأايدي، استخدمه قبل education_enroll."
        ),
    )
    limit: int | None = Field(
        default=None,
        description="أقصى عدد مستويات في عرض concise (اختياري — الافتراضي كل المستويات)",
    )

class EnrollInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    customer_phone: str = Field(..., description="رقم هاتف ولي الأمر")
    customer_name: str = Field(default="", description="اسم ولي الأمر (اختياري إذا كان موجوداً)")
    student_name: str = Field(..., description="اسم الطالب بالكامل")
    student_grade: str = Field(default="", description="الصف الدراسي أو المستوى (اختياري)")
    package_id: str = Field(..., description="معرف الباقة المختارة")
    amount_paid: float = Field(default=0, description="المبلغ المدفوع (اختياري، 0 للدفع لاحقاً)")

class ScheduleSessionInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    enrollment_id: str = Field(..., description="معرف التسجيل")
    scheduled_at: str = Field(..., description="تاريخ ووقت الحصة بصيغة YYYY-MM-DDTHH:MM (مثال: 2026-07-10T15:00)")
    planned_duration: int = Field(default=60, description="المدة المخططة بالدقائق (اختياري، افتراضي 60)")
    topic: str = Field(default="", description="موضوع الحصة (اختياري)")

class SessionsForPhoneInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    phone: str = Field(..., description="رقم هاتف ولي الأمر")
    status: str = Field(default="", description="حالة الحصة للتصفية: SCHEDULED, CONFIRMED, CANCELLED (اختياري)")

class CancelSessionInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    session_id: str = Field(..., description="معرف الحصة")

class DemoDayBookInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    demo_day_id: str = Field(..., description="معرف فعالية الديمو داي (من education_info → upcoming_demo_days.id)")
    student_name: str = Field(..., description="اسم الطفل بالكامل")
    phone: str = Field(..., description="رقم موبايل ولي الأمر")
    guardian_name: str = Field(default="", description="اسم ولي الأمر (اختياري)")
    age: int | None = Field(default=None, description="سن الطفل بالأرقام (اختياري)")
    grade: str = Field(default="", description="الصف الدراسي (اختياري)")
    notes: str = Field(default="", description="ملاحظات من المحادثة (اختياري)")
    conversation_id: str = Field(default="", description="معرف المحادثة (auto-injected عند توفره)")


class DemoDayRequestInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    student_name: str = Field(..., description="اسم الطفل بالكامل")
    phone: str = Field(..., description="رقم موبايل ولي الأمر")
    guardian_name: str = Field(default="", description="اسم ولي الأمر (اختياري)")
    age: int | None = Field(default=None, description="سن الطفل بالأرقام (اختياري)")
    grade: str = Field(default="", description="الصف الدراسي (اختياري)")
    location_preference: str = Field(
        default="ANY",
        description="تفضيل الحضور: OFFLINE (حضوري بالفرع) أو ONLINE (أونلاين) أو ANY (أي منهما)",
    )
    branch_id: str = Field(default="", description="معرف الفرع المفضل من education_branches_list إن وُجد (اختياري)")
    preferred_branch: str = Field(default="", description="اسم الفرع المفضل كما ذكره ولي الأمر (اختياري)")
    notes: str = Field(default="", description="أي ملاحظات أو مواعيد مفضلة ذكرها ولي الأمر (اختياري)")
    conversation_id: str = Field(default="", description="معرف المحادثة (auto-injected عند توفره)")


class BranchesInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")


class BranchLocationInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    branch_id: str = Field(..., description="معرف الفرع من education_branches_list → branches[].id")
    phone: str = Field(..., description="رقم موبايل العميل على واتساب")
    message: str = Field(default="", description="جملة قصيرة تتبعت ورا اللوكيشن (اختياري)")


class DemoDayListInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    status: str = Field(default="", description="تصفية بالحالة: SCHEDULED / IN_PROGRESS / COMPLETED / CANCELLED (اختياري)")
    include_past: bool = Field(default=False, description="true لضم الفعاليات اللي خلصت (اختياري)")
    limit: int = Field(default=20, description="أقصى عدد فعاليات في النتيجة (افتراضي 20)")


class DemoDayCreateInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    title: str = Field(..., description="عنوان الفعالية كما كتبه الفريق بالحرف — ممنوع إعادة صياغته أو تلخيصه")
    scheduled_at: str = Field(..., description="موعد الانعقاد بتوقيت المركز بصيغة YYYY-MM-DDTHH:MM (مثال: 2026-12-10T17:00)")
    duration_minutes: int = Field(default=60, description="مدة الفعالية بالدقائق (15–480)")
    capacity: int = Field(default=20, description="عدد المقاعد (1–500)")
    location_type: str = Field(default="ONLINE", description="ONLINE أو OFFLINE")
    meeting_link: str = Field(default="", description="لينك الاجتماع (للفعاليات الأونلاين)")
    branch_id: str = Field(default="", description="معرف الفرع من education_demo_day_list → branches[].id (للفعاليات الحضورية)")
    room: str = Field(default="", description="اسم القاعة أو المعمل (للفعاليات الحضورية)")
    subject_id: str = Field(default="", description="معرف المادة/المسار (اختياري، من education_info → subjects[].id)")
    description: str = Field(default="", description="وصف الفعالية (اختياري)")
    notes: str = Field(default="", description="ملاحظات تشغيلية للفريق (اختياري)")
    event_type: str = Field(default="DEMO", description="DEMO (يوم تجريبي مجاني) أو WEBINAR (ويبنار مجاني) أو CAMP (كامب مدفوع)")
    price: float | None = Field(default=None, description="سعر الكامب بالجنيه — مطلوب مع CAMP فقط، وممنوع تخمينه")


class DemoDayUpdateInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    demo_day_id: str = Field(..., description="معرف الفعالية من education_demo_day_list")
    title: str | None = Field(default=None, description="عنوان جديد (اختياري)")
    scheduled_at: str | None = Field(default=None, description="موعد جديد بتوقيت المركز بصيغة YYYY-MM-DDTHH:MM (اختياري)")
    duration_minutes: int | None = Field(default=None, description="مدة جديدة بالدقائق (اختياري)")
    capacity: int | None = Field(default=None, description="عدد مقاعد جديد (اختياري)")
    location_type: str | None = Field(default=None, description="ONLINE أو OFFLINE (اختياري)")
    meeting_link: str | None = Field(default=None, description="لينك اجتماع جديد (اختياري)")
    branch_id: str | None = Field(default=None, description="معرف فرع جديد من branches[].id (اختياري)")
    room: str | None = Field(default=None, description="قاعة أو معمل جديد (اختياري)")
    status: str | None = Field(default=None, description="SCHEDULED / IN_PROGRESS / COMPLETED / CANCELLED — الإلغاء = CANCELLED (اختياري)")
    description: str | None = Field(default=None, description="وصف جديد (اختياري)")
    notes: str | None = Field(default=None, description="ملاحظات جديدة (اختياري)")
    event_type: str | None = Field(default=None, description="DEMO أو WEBINAR أو CAMP (اختياري)")
    price: float | None = Field(default=None, description="سعر الكامب بالجنيه (اختياري، مع CAMP)")


class DemoLeadWorkloadInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    user_id: str = Field(default="", description="Signed-in supervisor user id (auto-injected)")


class DemoLeadAssignInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    user_id: str = Field(default="", description="Signed-in supervisor user id (auto-injected)")
    from_employee: str = Field(default="", description="اسم أو id الموظف المنقول منه كل الليدز المفتوحة (اختياري)")
    to_employees: list[str] = Field(
        default_factory=list,
        description="أسماء أو ids الموظفين المستلمين للتعيين أو النقل (اختياري)",
    )
    lead_ids: list[str] = Field(
        default_factory=list,
        description="ليدز بعينها من unassignedLeads[].leadId — مع to_employees بس (اختياري)",
    )
    count: int | None = Field(
        default=None, ge=1, le=100,
        description="عدد الليدز (1–100)، الأقدم الأول — مع to_employees بس (اختياري)",
    )
    approved: bool = Field(default=False, description="موافقة المشرف (platform-injected عند تنفيذ الاعتماد)")


async def education_info(input_data: InfoInput) -> dict[str, Any]:
    """Returns the education center catalog: a compact level/age/price table by default (concise), or full packages with ids (detailed), plus upcoming demo days with their Cairo date/time and available seats. ALWAYS call this for any question about programs, prices, levels, packages, or the demo day schedule."""
    return await education_tools.get_center_info(
        input_data.company_id,
        response_format=input_data.response_format,
        limit=input_data.limit,
    )

async def education_enroll(input_data: EnrollInput) -> dict[str, Any]:
    """Enrolls a student: finds or creates customer (parent) by phone, creates student, creates enrollment."""
    return await education_tools.enroll_student(
        company_id=input_data.company_id,
        customer_phone=input_data.customer_phone,
        customer_name=input_data.customer_name,
        student_name=input_data.student_name,
        student_grade=input_data.student_grade,
        package_id=input_data.package_id,
        amount_paid=input_data.amount_paid,
    )

async def education_schedule_session(input_data: ScheduleSessionInput) -> dict[str, Any]:
    """Schedules a new session for an existing enrollment."""
    return await education_tools.schedule_session(
        company_id=input_data.company_id,
        enrollment_id=input_data.enrollment_id,
        scheduled_at=input_data.scheduled_at,
        planned_duration=input_data.planned_duration,
        topic=input_data.topic,
    )

async def education_sessions(input_data: SessionsForPhoneInput) -> dict[str, Any]:
    """Returns all sessions (upcoming and past) for a parent's phone number."""
    return await education_tools.get_sessions_for_phone(
        company_id=input_data.company_id,
        phone=input_data.phone,
        status=input_data.status,
    )

async def education_cancel_session(input_data: CancelSessionInput) -> dict[str, Any]:
    """Cancels a scheduled session."""
    return await education_tools.cancel_session(
        company_id=input_data.company_id,
        session_id=input_data.session_id,
    )


async def education_demo_day_book(input_data: DemoDayBookInput) -> dict[str, Any]:
    """Books a child into a demo day: creates/finds the guardian customer, the student, and the demo-day attendee."""
    return await education_tools.book_demo_day(
        company_id=input_data.company_id,
        demo_day_id=input_data.demo_day_id,
        student_name=input_data.student_name,
        phone=input_data.phone,
        guardian_name=input_data.guardian_name,
        age=input_data.age,
        grade=input_data.grade,
        notes=input_data.notes,
        conversation_id=input_data.conversation_id or None,
    )


async def education_demo_day_request(input_data: DemoDayRequestInput) -> dict[str, Any]:
    """Records a Demo Day waitlist request when no upcoming Demo Day event is scheduled, alerting the team automatically."""
    return await education_tools.request_demo_day(
        company_id=input_data.company_id,
        student_name=input_data.student_name,
        phone=input_data.phone,
        guardian_name=input_data.guardian_name,
        age=input_data.age,
        grade=input_data.grade,
        location_preference=input_data.location_preference,
        branch_id=input_data.branch_id,
        preferred_branch=input_data.preferred_branch,
        notes=input_data.notes,
        conversation_id=input_data.conversation_id or None,
    )


async def education_branches_list(input_data: BranchesInput) -> dict[str, Any]:
    """Lists every branch with its halls (id, name, capacity, type, active)."""
    return await education_tools.list_branches(company_id=input_data.company_id)


async def education_branch_location(input_data: BranchLocationInput) -> dict[str, Any]:
    """Sends a real WhatsApp location pin for one branch."""
    return await education_tools.send_branch_location(
        company_id=input_data.company_id,
        branch_id=input_data.branch_id,
        phone=input_data.phone,
        message=input_data.message,
    )


async def education_demo_day_list(input_data: DemoDayListInput) -> dict[str, Any]:
    """Lists the center's demo days (any status) with ids, seats and branch ids — the merchant's board."""
    return await education_tools.list_demo_days(
        company_id=input_data.company_id,
        status=input_data.status,
        include_past=input_data.include_past,
        limit=input_data.limit,
    )


async def education_demo_day_create(input_data: DemoDayCreateInput) -> dict[str, Any]:
    """Creates a demo-day event (title + local start time are mandatory)."""
    return await education_tools.create_demo_day(
        company_id=input_data.company_id,
        title=input_data.title,
        scheduled_at=input_data.scheduled_at,
        duration_minutes=input_data.duration_minutes,
        capacity=input_data.capacity,
        location_type=input_data.location_type,
        meeting_link=input_data.meeting_link,
        branch_id=input_data.branch_id,
        room=input_data.room,
        subject_id=input_data.subject_id,
        description=input_data.description,
        notes=input_data.notes,
        event_type=input_data.event_type,
        price=input_data.price,
    )


async def education_demo_day_update(input_data: DemoDayUpdateInput) -> dict[str, Any]:
    """Updates a demo-day event: reschedule, capacity, venue, or status=CANCELLED."""
    return await education_tools.update_demo_day(
        company_id=input_data.company_id,
        demo_day_id=input_data.demo_day_id,
        title=input_data.title,
        scheduled_at=input_data.scheduled_at,
        duration_minutes=input_data.duration_minutes,
        capacity=input_data.capacity,
        location_type=input_data.location_type,
        meeting_link=input_data.meeting_link,
        branch_id=input_data.branch_id,
        room=input_data.room,
        status=input_data.status,
        description=input_data.description,
        notes=input_data.notes,
        event_type=input_data.event_type,
        price=input_data.price,
    )


async def education_demo_lead_workload(input_data: DemoLeadWorkloadInput) -> dict[str, Any]:
    """Workload of the Demo Day lead team plus the leads nobody owns yet."""
    asker = asking_user()
    if not asker:
        return {
            "success": False,
            "error": "SIGN_IN_REQUIRED",
            "message": "أرقام فريق الديمو داي متاحة للمشرف من حسابه بس.",
        }
    return await education_tools.demo_lead_workload(input_data.company_id, asker[0])


async def education_demo_lead_assign(input_data: DemoLeadAssignInput) -> dict[str, Any]:
    """Distribute, assign or move Demo Day leads (supervisor, approved)."""
    asker = asking_user()
    user_id = asker[0] if asker else ""
    if not user_id and input_data.approved:
        user_id = str(input_data.user_id or "").strip()
    if not user_id:
        return {
            "success": False,
            "error": "SIGN_IN_REQUIRED",
            "message": "توزيع الليدز متاح للمشرف من حسابه بس.",
        }
    return await education_tools.assign_demo_leads(
        input_data.company_id,
        user_id,
        from_employee=input_data.from_employee,
        to_employees=input_data.to_employees,
        lead_ids=input_data.lead_ids,
        count=input_data.count,
    )


education_demo_lead_workload_tool = FunctionTool(
    name="education_demo_lead_workload",
    description=(
        "(للمشرف فقط — مش لولي الأمر) توزيع ليدز الديمو داي على الموظفين: "
        "عدد الليدز المفتوحة لكل موظف والليدز اللي لسه مش مع حد (من غير أرقام تليفونات) "
        "ومدى تفعيل التوزيع التلقائي. استخدمها قبل أي تعيين أو نقل."
    ),
    func=education_demo_lead_workload,
    input_model=DemoLeadWorkloadInput,
    facts=ToolFacts("أحمال فريق ليدز الديمو داي", "read", only=("staff", "asker")),
)

education_demo_lead_assign_tool = FunctionTool(
    name="education_demo_lead_assign",
    description=(
        "(للمشرف فقط — بيوقف على الموافقة) توزيع أو نقل ليدز الديمو داي. "
        "من غير معاملات: توزيع الليدز غير المعيّنة حسب إعدادات المركز. "
        "from_employee: نقل كل ليدز موظف مفتوحة لزملائه. "
        "to_employees: تعيين الليدز غير المعيّنة لموظفين بالتساوي (يدور على الاسم أو الـ id). "
        "لو رجعت matches يبقى الاسم مش واضح: اسأل المشرف يقصد مين وابعت الـ id."
    ),
    func=education_demo_lead_assign,
    input_model=DemoLeadAssignInput,
    # Moves work between people.
    facts=ToolFacts("توزيع ليدز الديمو داي", "approval", only=("staff", "asker")),
)


education_branches_list_tool = FunctionTool(
    name="education_branches_list",
    description=(
        "فروع المركز التعليمي وقاعاته: لكل فرع id واسم وعنوان وتليفون ومواعيد عمل، "
        "ومعاه كل القاعات (id، الاسم، السعة، النوع، ومتاحة ولا لا) وإجمالي السعة، "
        "وكمان mapUrl — رابط لوكيشن الفرع على خرائط جوجل. "
        "استخدمها لأي سؤال عن فروع المركز أو القاعات أو سعة المكان، وقبل تحديد branch_id أو room لفعالية حضورية. "
        "لو العميل طلب اللوكيشن ابعته زي ما هو من mapUrl بالحرف — ممنوع تألف رابط أو تقول إنك مش قادر تبعت اللوكيشن. "
        "ولو عايز تبعت لوكيشن بين حقيقي على واتساب استخدم education_branch_location."
    ),
    func=education_branches_list,
    input_model=BranchesInput,
    facts=ToolFacts("الفروع والقاعات", "read"),
)

education_branch_location_tool = FunctionTool(
    name="education_branch_location",
    description=(
        "تبعث لوكيشن بين حقيقي على واتساب للعميل (مش لينك) لفرع المركز. "
        "استخدمها لما العميل يقول «ابعتلي اللوكيشن» أو يسأل إزاي يوصل للفرع. "
        "لازم branch_id من education_branches_list ورقم موبايل العميل. "
        "لو رجعت missing_coordinates:true يبقى الفرع ناقصه خط عرض/طول — قول للفريق يكمّله من صفحة الفروع، "
        "وممنوع تقول للعميل إنك بعت لوكيشن قبل success:true. وللينك العادي استخدم mapUrl من education_branches_list."
    ),
    func=education_branch_location,
    input_model=BranchLocationInput,
    # One location pin the customer asked for.
    facts=ToolFacts("إرسال موقع الفرع", "direct"),
)

demo_day_list_tool = FunctionTool(
    name="education_demo_day_list",
    description=(
        "لوحة الديمو داي الكاملة (كل الفعاليات بكل الحالات) مع الأرقام والتعريفات: id كل فعالية، "
        "الموعد بتوقيت المركز، عدد المقاعد والمسجلين، الفرع، وقائمة فروع المركز (branches) لاختيار branch_id. "
        "استخدمها قبل أي تعديل أو إنشاء فعالية جديدة."
    ),
    func=education_demo_day_list,
    input_model=DemoDayListInput,
    facts=ToolFacts("فعاليات الديمو داي", "read"),
)

demo_day_create_tool = FunctionTool(
    name="education_demo_day_create",
    description=(
        "إنشاء فعالية جديدة: ديمو داي أو ويبنار أو كامب مدفوع بسعره (للفريق فقط — مش لولي الأمر): العنوان زي ما الفريق كتبه بالحرف + موعد الانعقاد بتوقيت المركز. "
        "الإجراء بيمر على موافقة الإدارة قبل التنفيذ. الفرع لازم يكون branch_id حقيقي من education_demo_day_list. "
        "لو رجعت already_exists: true يبقى الفعالية موجودة بنفس العنوان والموعد — مفيش تكرار، قول للفريق إنها موجودة."
    ),
    func=education_demo_day_create,
    input_model=DemoDayCreateInput,
    # Creating or moving an event sends WhatsApp notices to every registered parent.
    facts=ToolFacts("إنشاء ديمو داي", "approval"),
)

demo_day_update_tool = FunctionTool(
    name="education_demo_day_update",
    description=(
        "تعديل فعالية ديمو داي موجودة: تغيير الموعد/المدة/المقاعد/الفرع/القاعة/العنوان أو الإلغاء بحالة CANCELLED. "
        "ابعت الحقول اللي هتتغير بس، والإجراء بيمر على موافقة الإدارة قبل التنفيذ."
    ),
    func=education_demo_day_update,
    input_model=DemoDayUpdateInput,
    # Creating or moving an event sends WhatsApp notices to every registered parent.
    facts=ToolFacts("تعديل ديمو داي", "approval"),
)


education_info_tool = FunctionTool(
    name="education_info",
    description=(
        "معلومات المركز التعليمي: المستويات والأعمار والأسعار + فعاليات الديمو داي القادمة. "
        "الافتراضي concise (جدول مضغوط فيه كل المستويات بأسعارها) — استخدمه لأي سؤال عن السعر أو السن أو المواعيد. "
        "لو محتاج package_id أو تفاصيل باقة كاملة استخدم response_format='detailed'."
    ),
    func=education_info,
    input_model=InfoInput,
    facts=ToolFacts("معلومات المركز التعليمي", "read"),
)

education_enroll_tool = FunctionTool(
    name="education_enroll",
    description="تسجيل طالب جديد في باقة دراسية: البحث عن ولي الأمر بالهاتف أو إنشائه، إنشاء الطالب، والتسجيل في الباقة.",
    func=education_enroll,
    input_model=EnrollInput,
    facts=ToolFacts("تسجيل طالب", "approval"),
)

education_schedule_session_tool = FunctionTool(
    name="education_schedule_session",
    description="جدولة حصة جديدة لتسجيل موجود. يجب أن يكون للتسجيل ساعات متبقية كافية.",
    func=education_schedule_session,
    input_model=ScheduleSessionInput,
    facts=ToolFacts("جدولة حصة", "approval"),
)

education_sessions_tool = FunctionTool(
    name="education_sessions",
    description="عرض الحصص المسجلة لولي الأمر باستخدام رقم الهاتف. يعرض جميع الحصص القادمة والسابقة.",
    func=education_sessions,
    input_model=SessionsForPhoneInput,
    facts=ToolFacts("حصص الطالب", "read"),
)

education_cancel_session_tool = FunctionTool(
    name="education_cancel_session",
    description="إلغاء حصة مجدولة (فقط الحصص ذات الحالة SCHEDULED يمكن إلغاؤها).",
    func=education_cancel_session,
    input_model=CancelSessionInput,
    facts=ToolFacts("إلغاء حصة", "approval"),
)

education_demo_day_book_tool = FunctionTool(
    name="education_demo_day_book",
    description=(
        "تسجيل طفل في فعالية (حجز فعلي فوري): ينشئ/يجيب عميل ولي الأمر + صف الحضور. "
        "استخدمها بعد جمع اسم الطفل ورقم ولي الأمر وسنه وتأكيد ولي الأمر، ومرّر demo_day_id من education_info. "
        "isFree=true يعني يوم تجريبي أو ويبنار مجاني. isFree=false يعني كامب مدفوع: ممنوع تقديمه كديمو داي أو كتجربة مجانية، "
        "ولازم تقول السعر (حسب السن من levels، أو priceEGP) وتاخد موافقة ولي الأمر عليه قبل الحجز."
    ),
    func=education_demo_day_book,
    input_model=DemoDayBookInput,
    # Free and reversible, and the parent expects a confirmed slot in the same conversation.
    facts=ToolFacts("حجز ديمو داي", "direct"),
)

education_demo_day_request_tool = FunctionTool(
    name="education_demo_day_request",
    description=(
        "تسجيل ولي أمر في قايمة متابعة الفريق عشان يتواصلوا معاه (بدون الحاجة لفعالية قادمة): "
        "استخدمها لأي ولي أمر ساب رقمه وعايز اشتراك شهري أو كامب أو معاد أو تفاصيل، ومعاد الحجز المباشر مش مناسب أو مش متاح، "
        "ومش لازم تذكر الديمو داي للعميل. اكتب اللي هو عايزه في notes. "
        "اجمع اسم الطفل + السن + رقم ولي الأمر + تفضيل الحضور (فرع/أونلاين) وسجّل الطلب فوراً — "
        "الطلب بيروح تلقائياً لفريق المركز في لوحة متابعة التسجيلات بإشعار فوري للتواصل وتحديد الموعد."
    ),
    func=education_demo_day_request,
    input_model=DemoDayRequestInput,
    # The customer asks for it, no money, reversible.
    facts=ToolFacts("تسجيل طلب ديمو داي (قائمة انتظار)", "direct"),
)

class UpdatePackagePriceInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    package_id: str = Field(..., description="معرف الباقة من education_info بـ response_format='detailed' → subjects[].packages[].id")
    new_price: int = Field(..., description="السعر الشهري الجديد بالجنيه (رقم صحيح)")
    reason: str = Field(default="", description="سبب التغيير (اختياري — بيتسجل في التدقيق)")
    approved: bool = Field(default=False, description="موافقة المالك (platform-injected عند تنفيذ الاعتماد)")


async def education_package_update_price(input_data: UpdatePackagePriceInput) -> dict[str, Any]:
    """Change one education package's monthly price. Always owner-approved; never free-running."""
    return await education_tools.update_package_price(
        company_id=input_data.company_id,
        package_id=input_data.package_id,
        new_price=input_data.new_price,
        reason=input_data.reason,
        approved=input_data.approved,
    )


# Declared after the handler: a FunctionTool that references a name defined
# further down raises NameError at import, and the registry's module discovery
# swallows it — which drops EVERY education tool, not just this one.
education_package_update_price_tool = FunctionTool(
    name="education_package_update_price",
    description=(
        "تغيير سعر باقة شهرية (سعر واحد محدد). إجراء مالي — بيتنفذ بعد اعتماد المالك فقط. "
        "استخدمها لما المالك يقول «خلي سعر الفئة X كذا» بدل ما تطلب منه يعدّلها بنفسه."
    ),
    func=education_package_update_price,
    input_model=UpdatePackagePriceInput,
    facts=ToolFacts("تعديل سعر باقة", "approval", only=("staff",)),
)


class CreateSubjectInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    name: str = Field(..., min_length=1, description="اسم المادة أو المسار أو البرنامج الموسمي (مثال: Winter Camp — فترة إجازة نصف السنة)")
    description: str = Field(default="", description="وصف البرنامج أو الفئات المستهدفة أو نوع الحضور (اختياري)")
    price: int = Field(default=0, ge=0, le=100_000, description="السعر الافتراضي إن وجد (اختياري، الافتراضي 0)")
    approved: bool = Field(default=False, description="موافقة المالك (platform-injected عند تنفيذ الاعتماد)")

    @model_validator(mode="after")
    def _validate_non_blank_name(self) -> CreateSubjectInput:
        if not str(self.name or "").strip():
            raise ValueError("اسم المادة أو المسار مطلوب")
        return self


class CreatePackageInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    name: str = Field(..., min_length=1, description="اسم الباقة (مثال: Winter Camp — فئة 6-8 سنوات)")
    hours_count: float = Field(..., gt=0, le=1000, description="إجمالي عدد الساعات في الباقة (مثال: 18)")
    price: int = Field(..., ge=0, le=100_000, description="سعر الباقة بالجنيه (مثال: 1500)")
    session_duration: int = Field(default=60, ge=15, le=600, description="مدة الحصة الواحدة بالدقائق (مثال: 180 لـ 3 ساعات، الافتراضي 60)")
    subject_id: str = Field(default="", description="معرف المسار/المادة من education_info (detailed) إن كانت موجودة (اختياري)")
    subject_name: str = Field(default="", description="اسم المسار/البرنامج الموسمي (مثال: Winter Camp — إجازة نصف السنة)؛ لو غير موجود يُنشأ تلقائياً مع أول باقة (اختياري)")
    description: str = Field(default="", description="وصف الباقة: نظام الأيام والأسبوعين، نوع الحضور حضوري/أونلاين/هجين، ملاحظات (اختياري)")
    age_from: int | None = Field(default=None, ge=3, le=99, description="أقل سن للفئة العمرية بالأرقام (مثال: 6 أو 9 أو 12 أو 15 — أي مدى عمري مسموح)")
    age_to: int | None = Field(default=None, ge=3, le=99, description="أكبر سن للفئة العمرية بالأرقام (مثال: 8 أو 11 أو 14 أو 17 — أي مدى عمري مسموح)")
    package_type: str = Field(default="GROUP", description="نظام الباقة: GROUP (مجموعات) أو PRIVATE (حصص فردية)")
    duration_months: int | None = Field(default=None, ge=1, le=24, description="المدة بالشهور للمسارات الشهرية فقط؛ اتركها فارغة للباقات الموسمية القصيرة (اختياري)")
    level_number: int | None = Field(default=None, ge=1, le=30, description="رقم المستوى في المسار المتدرج فقط؛ اتركها فارغة للبرامج المستقلة مثل Winter Camp (اختياري)")
    approved: bool = Field(default=False, description="موافقة المالك (platform-injected عند تنفيذ الاعتماد)")

    @model_validator(mode="after")
    def _validate_package(self) -> CreatePackageInput:
        if not str(self.name or "").strip():
            raise ValueError("اسم الباقة مطلوب")
        if str(self.package_type or "GROUP").strip().upper() not in ("GROUP", "PRIVATE"):
            raise ValueError("package_type يجب أن يكون GROUP أو PRIVATE")
        if self.age_from is not None and self.age_to is not None and self.age_from > self.age_to:
            raise ValueError(f"الفئة العمرية غير صالحة: age_from ({self.age_from}) أكبر من age_to ({self.age_to})")
        return self


class UpdatePackageInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    package_id: str = Field(..., min_length=1, description="معرف الباقة من education_info (detailed) → subjects[].packages[].id")
    name: str | None = Field(default=None, description="اسم جديد للباقة (اختياري)")
    description: str | None = Field(default=None, description="وصف جديد يشمل نوع الحضور أو الجدول (اختياري)")
    hours_count: float | None = Field(default=None, gt=0, le=1000, description="عدد ساعات جديد (اختياري)")
    session_duration: int | None = Field(default=None, ge=15, le=600, description="مدة الحصة بالدقائق (اختياري)")
    price: int | None = Field(default=None, ge=0, le=100_000, description="السعر الجديد بالجنيه (اختياري)")
    age_from: int | None = Field(default=None, ge=3, le=99, description="أقل سن جديد (اختياري)")
    age_to: int | None = Field(default=None, ge=3, le=99, description="أكبر سن جديد (اختياري)")
    package_type: str | None = Field(default=None, description="GROUP أو PRIVATE (اختياري)")
    duration_months: int | None = Field(default=None, ge=1, le=24, description="المدة بالشهور (اختياري)")
    level_number: int | None = Field(default=None, ge=1, le=30, description="رقم المستوى (اختياري)")
    is_active: bool | None = Field(default=None, description="تفعيل (true) أو تعطيل (false) الباقة (اختياري)")
    reason: str = Field(default="", description="سبب التعديل للتدقيق (اختياري)")
    approved: bool = Field(default=False, description="موافقة المالك (platform-injected عند تنفيذ الاعتماد)")

    @model_validator(mode="after")
    def _validate_patch(self) -> UpdatePackageInput:
        if self.package_type is not None and str(self.package_type).strip():
            if str(self.package_type).strip().upper() not in ("GROUP", "PRIVATE"):
                raise ValueError("package_type يجب أن يكون GROUP أو PRIVATE")
        if self.age_from is not None and self.age_to is not None and self.age_from > self.age_to:
            raise ValueError(f"الفئة العمرية غير صالحة: age_from ({self.age_from}) أكبر من age_to ({self.age_to})")
        return self


async def education_subject_create(input_data: CreateSubjectInput) -> dict[str, Any]:
    """Create a new education subject/program track (e.g. seasonal camp). Owner-approved."""
    return await education_tools.create_subject(
        company_id=input_data.company_id,
        name=input_data.name,
        description=input_data.description,
        price=input_data.price,
        approved=input_data.approved,
    )


async def education_package_create(input_data: CreatePackageInput) -> dict[str, Any]:
    """Create a new education package with any custom age range, hours, session duration, and price. Owner-approved."""
    return await education_tools.create_package(
        company_id=input_data.company_id,
        name=input_data.name,
        hours_count=input_data.hours_count,
        price=input_data.price,
        session_duration=input_data.session_duration,
        subject_id=input_data.subject_id,
        subject_name=input_data.subject_name,
        description=input_data.description,
        age_from=input_data.age_from,
        age_to=input_data.age_to,
        package_type=input_data.package_type,
        duration_months=input_data.duration_months,
        level_number=input_data.level_number,
        approved=input_data.approved,
    )


async def education_package_update(input_data: UpdatePackageInput) -> dict[str, Any]:
    """Update an existing education package's fields (name, description, hours, ages, price, status). Owner-approved."""
    return await education_tools.update_package(
        company_id=input_data.company_id,
        package_id=input_data.package_id,
        name=input_data.name,
        description=input_data.description,
        hours_count=input_data.hours_count,
        session_duration=input_data.session_duration,
        price=input_data.price,
        age_from=input_data.age_from,
        age_to=input_data.age_to,
        package_type=input_data.package_type,
        duration_months=input_data.duration_months,
        level_number=input_data.level_number,
        is_active=input_data.is_active,
        reason=input_data.reason,
        approved=input_data.approved,
    )


education_subject_create_tool = FunctionTool(
    name="education_subject_create",
    description=(
        "(للفريق والإدارة فقط — اعتماد المالك إلزامي) إنشاء مادة أو برنامج/مسار تعليمي جديد "
        "(مثل Winter Camp أو برنامج صيفي مستقل عن المستويات الشهرية). "
        "لو المادة موجودة بنفس الاسم بترجع already_exists:true بدون تكرار."
    ),
    func=education_subject_create,
    input_model=CreateSubjectInput,
    facts=ToolFacts("إنشاء مسار أو مادة تعليمية", "approval", only=("staff",)),
)

education_package_create_tool = FunctionTool(
    name="education_package_create",
    description=(
        "(للفريق والإدارة فقط — اعتماد المالك إلزامي) إنشاء باقة تعليمية جديدة لأي فئة عمرية مخصصة "
        "(age_from و age_to حرّة بالكامل مثل 6-8، 9-11، 12-14، 15-17) وبأي عدد ساعات ومدة حصة وسعر "
        "— مناسبة للباقات الموسمية (مثل Winter Camp) والمستويات الشهرية. "
        "مرّر subject_id لمسار قائم أو subject_name لإنشاء المسار/المعسكر تلقائياً وربط الباقات تحته. "
        "للبرامج ذات عدة فئات عمرية، استدعِ الأداة مرة لكل فئة عمرية بنفس subject_name."
    ),
    func=education_package_create,
    input_model=CreatePackageInput,
    # Prices and the catalog belong to the merchant.
    facts=ToolFacts("إنشاء باقة تعليمية", "approval", only=("staff",)),
)

education_package_update_tool = FunctionTool(
    name="education_package_update",
    description=(
        "(للفريق والإدارة فقط — اعتماد المالك إلزامي) تعديل بيانات باقة تعليمية قائمة: "
        "الاسم، الوصف (مثل نوع الحضور)، عدد الساعات، مدة الحصة، السعر، الفئة العمرية (age_from/age_to)، "
        "نوع الباقة (GROUP/PRIVATE)، أو التفعيل/التعطيل (is_active). ابعت الحقول المتغيرة فقط."
    ),
    func=education_package_update,
    input_model=UpdatePackageInput,
    facts=ToolFacts("تعديل باقة تعليمية", "approval", only=("staff",)),
)


class FunnelStatsInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    period: str = Field(default="all", description="الفترة الزمنية: all, 30d, 7d, today")


class NotificationRulesReadInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    category: str = Field(
        default="",
        description="تصفية حسب التصنيف اختيارياً: demoday, enrollment, sessions, payments, reminders, exams, teacher",
    )


class NotificationLogsInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    event_type: str = Field(default="", description="نوع الحدث اختيارياً (مثال: education_demo_day_registered)")
    status: str = Field(default="", description="تصفية الحالة اختيارياً: SENT, DELIVERED, READ, FAILED, success, failed")
    search: str = Field(default="", description="بحث جزئي برقم الهاتف (اختياري)")
    limit: int = Field(default=30, description="عدد السجلات المطلوبة (حتى 100)")


async def education_funnel_stats(input_data: FunnelStatsInput) -> dict[str, Any]:
    """Admin/operations read-only tool: returns education funnel counts, Demo Day show-up rate, and conversion rate. Never share internal KPIs with parents/students."""
    return await education_tools.get_funnel_stats(
        company_id=input_data.company_id,
        period=input_data.period,
    )


async def education_notification_rules_read(input_data: NotificationRulesReadInput) -> dict[str, Any]:
    """Admin/operations read-only tool: lists all WhatsApp automation triggers/templates (enabled, channel, delay) for the education center."""
    return await education_tools.get_notification_rules(
        company_id=input_data.company_id,
        category=input_data.category,
    )


async def education_notification_logs(input_data: NotificationLogsInput) -> dict[str, Any]:
    """Admin/operations read-only tool: returns recent WhatsApp notification delivery logs (SENT/DELIVERED/READ/FAILED + failure reasons) with masked phone numbers."""
    return await education_tools.get_notification_logs(
        company_id=input_data.company_id,
        event_type=input_data.event_type,
        status=input_data.status,
        search=input_data.search,
        limit=input_data.limit,
    )


education_funnel_stats_tool = FunctionTool(
    name="education_funnel_stats",
    description="(للفريق والإدارة فقط — مش لولي الأمر) قراءة إحصائيات فانل التعليم والديمو داي: عدد المسجلين، نسبة الحضور الفعلي، نسبة التحويل للاشتراك، وتكرار الشراء.",
    func=education_funnel_stats,
    input_model=FunnelStatsInput,
    # Covers every customer, not only the one in the conversation.
    facts=ToolFacts("إحصائيات التسجيل", "read", only=("staff",)),
)

education_notification_rules_read_tool = FunctionTool(
    name="education_notification_rules_read",
    description="(للفريق والإدارة فقط — مش لولي الأمر) قراءة حالة أتمتة وجدولة إشعارات الواتساب للتعليم (أي الأحداث مفعلة/معطلة، القناة، وتوقيت التذكير).",
    func=education_notification_rules_read,
    input_model=NotificationRulesReadInput,
    # Covers every customer, not only the one in the conversation.
    facts=ToolFacts("قواعد الإشعارات", "read", only=("staff",)),
)

education_notification_logs_tool = FunctionTool(
    name="education_notification_logs",
    description="(للفريق والإدارة فقط — مش لولي الأمر) قراءة سجل إرسال إشعارات الواتساب التعليمية مع حالات التسليم الفعلية (SENT / DELIVERED / READ / FAILED) وأسباب الفشل.",
    func=education_notification_logs,
    input_model=NotificationLogsInput,
    # Covers every customer, not only the one in the conversation.
    facts=ToolFacts("سجل الإشعارات", "read", only=("staff",)),
)


__all_tools__ = [
    education_info_tool,
    education_subject_create_tool,
    education_package_create_tool,
    education_package_update_tool,
    education_package_update_price_tool,
    education_enroll_tool,
    education_schedule_session_tool,
    education_sessions_tool,
    education_cancel_session_tool,
    education_demo_day_book_tool,
    education_demo_day_request_tool,
    education_branches_list_tool,
    education_branch_location_tool,
    demo_day_list_tool,
    demo_day_create_tool,
    demo_day_update_tool,
    education_demo_lead_workload_tool,
    education_demo_lead_assign_tool,
    education_funnel_stats_tool,
    education_notification_rules_read_tool,
    education_notification_logs_tool,
]
