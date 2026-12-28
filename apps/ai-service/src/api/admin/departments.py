from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.admin.agents_schemas import DepartmentRead
from src.db.models.agent import AgentDepartment
from src.db.session import get_session

router = APIRouter()

SessionDep = Annotated[AsyncSession, Depends(get_session)]


@router.get("/departments", response_model=list[DepartmentRead])
async def list_departments(
    session: SessionDep,
    company_id: str = Query(..., min_length=1),
) -> list[DepartmentRead]:
    """List all agent departments for a company."""
    stmt = (
        select(AgentDepartment)
        .where(AgentDepartment.company_id == company_id)
        .order_by(AgentDepartment.sort_order)
    )
    result = await session.execute(stmt)
    departments = result.scalars().all()
    return [
        DepartmentRead(
            id=d.id,
            company_id=d.company_id,
            key=d.key,
            name=d.name,
            description=d.description,
            icon=d.icon,
            sort_order=d.sort_order,
        )
        for d in departments
    ]
