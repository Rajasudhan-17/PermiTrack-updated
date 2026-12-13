from sqlalchemy import false, select

from ..extensions import db
from ..models import ClassGroup, Department, OD, Role, User


def hod_department_ids(user):
    """Return all department IDs managed by or assigned to an HOD user."""
    if not user or getattr(user, "role", None) != Role.HOD.value or not getattr(user, "id", None):
        return []
    dept_ids = [
        row[0]
        for row in db.session.query(Department.id).filter(Department.hod_id == user.id).all()
    ]
    if getattr(user, "department_id", None) and user.department_id not in dept_ids:
        dept_ids.append(user.department_id)
    return dept_ids


def hod_department_subquery(user):
    """Return a single SQL subquery yielding department IDs belonging to an HOD user."""
    user_dept_id = getattr(user, "department_id", None)
    if user_dept_id:
        return select(Department.id).where(
            (Department.hod_id == user.id) | (Department.id == user_dept_id)
        )
    return select(Department.id).where(Department.hod_id == user.id)


def is_hod_for_user(hod_user, target_user):
    """Return True if hod_user leads or belongs as HOD to target_user's department."""
    if not hod_user or getattr(hod_user, "role", None) != Role.HOD.value or not getattr(hod_user, "id", None):
        return False
    if not target_user:
        return False
    target_dept_id = getattr(target_user, "department_id", None)
    target_dept = getattr(target_user, "department", None)
    if target_dept and target_dept.hod_id == hod_user.id:
        return True
    if target_dept_id and target_dept_id in hod_department_ids(hod_user):
        return True
    return False


def accessible_class_groups_query(user, query_options=()):
    """Return a SQLAlchemy query of ClassGroup rows the user is authorized to manage."""
    query = ClassGroup.query.options(*query_options) if query_options else ClassGroup.query
    if not user or not getattr(user, "id", None):
        return query.filter(false())

    role = getattr(user, "role", None)
    if role == Role.ADMIN.value:
        return query
    if role == Role.HOD.value:
        dept_subq = hod_department_subquery(user)
        return query.filter(ClassGroup.department_id.in_(dept_subq))
    if role == Role.FACULTY.value:
        user_cg_id = getattr(user, "class_group_id", None)
        if user_cg_id:
            return query.filter((ClassGroup.faculty_id == user.id) | (ClassGroup.id == user_cg_id))
        return query.filter(ClassGroup.faculty_id == user.id)
    return query.filter(false())


def can_access_class_group(user, class_group):
    """Check whether user may inspect or mark attendance for a given ClassGroup."""
    if not user or not getattr(user, "id", None) or not class_group:
        return False

    role = getattr(user, "role", None)
    if role == Role.ADMIN.value:
        return True
    if role == Role.HOD.value:
        return bool(class_group.department_id and class_group.department_id in hod_department_ids(user))
    if role == Role.FACULTY.value:
        if class_group.faculty_id == user.id:
            return True
        return bool(getattr(user, "class_group_id", None) and user.class_group_id == class_group.id)
    return False


def _scoped_students_predicate(user):
    if not user or not getattr(user, "id", None):
        return false()

    role = getattr(user, "role", None)
    if role == Role.ADMIN.value:
        return User._role == Role.STUDENT.value
    if role == Role.HOD.value:
        return (User._role == Role.STUDENT.value) & (
            User.department_id.in_(hod_department_subquery(user))
        )
    if role == Role.FACULTY.value:
        class_subq = select(ClassGroup.id).where(ClassGroup.faculty_id == user.id)
        return (User._role == Role.STUDENT.value) & (
            (User.faculty_id == user.id) | (User.class_group_id.in_(class_subq))
        )
    if role == Role.MENTOR.value:
        return (User._role == Role.STUDENT.value) & (User.mentor_id == user.id)
    return false()


def scoped_students_query(user, query_options=()):
    """Return a SQLAlchemy query of student rows strictly within the caller's authorized scope."""
    query = User.query.options(*query_options) if query_options else User.query
    return query.filter(_scoped_students_predicate(user))


def scoped_students_count(user):
    """Return the count of students strictly within the caller's authorized scope in a single SQL query."""
    role = getattr(user, "role", None)
    if role not in (Role.ADMIN.value, Role.HOD.value, Role.FACULTY.value, Role.MENTOR.value):
        return 0
    return int(db.session.query(db.func.count(User.id)).filter(_scoped_students_predicate(user)).scalar() or 0)


def can_access_student(user, student, *, allow_event_coordinator=False, require_student_role=True):
    """Check whether caller can access the given student's directory/detail/attendance history."""
    if not user or not getattr(user, "id", None) or not student:
        return False
    if require_student_role and getattr(student, "db_role", None) != Role.STUDENT.value:
        return False
    if user.id == student.id:
        return True

    role = getattr(user, "role", None)
    if role == Role.ADMIN.value:
        return True
    if role == Role.HOD.value:
        return is_hod_for_user(user, student)
    if role == Role.MENTOR.value:
        return student.mentor_id == user.id
    if role == Role.FACULTY.value:
        if student.faculty_id == user.id:
            return True
        if student.class_group and student.class_group.faculty_id == user.id:
            return True
        return False
    if allow_event_coordinator and role == Role.EVENT_COORDINATOR.value:
        return OD.query.filter_by(requested_by=student.id, event_coordinator_id=user.id).first() is not None
    return False


def can_view_leave_proof(user, leave):
    """Check whether user is authorized to inspect a Leave request's proof document or approval letter."""
    if not user or not getattr(user, "id", None) or not leave:
        return False
    if getattr(user, "role", None) == Role.ADMIN.value or user.id == leave.requested_by:
        return True
    requester = leave.requester
    if not requester:
        return False

    role = getattr(user, "role", None)
    if role == Role.MENTOR.value:
        return requester.mentor_id == user.id
    if role == Role.FACULTY.value:
        if requester.faculty_id == user.id:
            return True
        return bool(requester.class_group and requester.class_group.faculty_id == user.id)
    if role == Role.HOD.value:
        return is_hod_for_user(user, requester)
    return False


def can_view_od_proof(user, od):
    """Check whether user is authorized to inspect an OD request's proof document or approval letter."""
    if not user or not getattr(user, "id", None) or not od:
        return False
    if getattr(user, "role", None) == Role.ADMIN.value or user.id == od.requested_by:
        return True

    requester = od.requester
    role = getattr(user, "role", None)
    if role == Role.EVENT_COORDINATOR.value:
        return od.event_coordinator_id == user.id
    if role == Role.MENTOR.value:
        return bool(requester and requester.mentor_id == user.id)
    if role == Role.FACULTY.value:
        if od.faculty_id == user.id:
            return True
        if requester and requester.faculty_id == user.id:
            return True
        return bool(requester and requester.class_group and requester.class_group.faculty_id == user.id)
    if role == Role.HOD.value:
        return is_hod_for_user(user, requester)
    return False
