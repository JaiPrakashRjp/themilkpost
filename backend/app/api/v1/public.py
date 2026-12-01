from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import DB
from app.models import Milkman, User

router = APIRouter(prefix="/public", tags=["public"])


class MilkmanChoice(BaseModel):
    id: int
    shop_name: str
    name: str
    phone: str


@router.get("/milkmen", response_model=list[MilkmanChoice])
def milkmen(db: DB) -> list[MilkmanChoice]:
    """The list new customers pick their milkman from: name and mobile number."""
    rows = db.execute(
        select(Milkman, User).join(User, User.id == Milkman.user_id)
        .where(Milkman.is_active, User.is_active).order_by(Milkman.shop_name)).all()
    return [MilkmanChoice(id=m.id, shop_name=m.shop_name, name=u.name, phone=u.phone) for m, u in rows]
