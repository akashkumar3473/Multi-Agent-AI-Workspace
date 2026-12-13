from database.database import get_db
from dependencies.auth_dependency import get_current_user
from fastapi import APIRouter, Depends, HTTPException
from models.user import User
from schemas.user_schema import UserLogin, UserRegister
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from utils.auth import hash_password, verify_password
from utils.jwt_handler import create_access_token

router = APIRouter()


@router.post("/register")
def register_user(user: UserRegister, db: Session = Depends(get_db)):
    # The unique constraint also handles concurrent attempts for the same email.
    db.add(User(name=user.name, email=user.email, password=hash_password(user.password)))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.query(User.id).filter(User.email == user.email).first() is None:
            raise
        raise HTTPException(status_code=400, detail="Email already exists") from None
    return {"message": "User registered successfully"}


@router.post("/login")
def login_user(user: UserLogin, db: Session = Depends(get_db)):
    account = db.query(User.id, User.email, User.password).filter(User.email == user.email).first()
    db.close()  # Release the connection before the expensive password check.
    if not account or not verify_password(user.password, account.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token({"user_id": account.id, "email": account.email})
    return {"access_token": token, "token_type": "bearer"}


@router.get("/me")
def get_profile(current_user: dict = Depends(get_current_user)):
    return {"user": current_user}
