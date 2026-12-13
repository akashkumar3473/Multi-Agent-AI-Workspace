import os
from datetime import UTC, datetime, timedelta

import jwt
from dotenv import load_dotenv

load_dotenv()
ALGORITHM = os.getenv("ALGORITHM", "HS256")
SECRET_KEY = os.getenv("SECRET_KEY", "").strip()


def validate_jwt_config() -> None:
    required = {"HS256": 32, "HS384": 48, "HS512": 64}.get(ALGORITHM)
    if not required:
        raise RuntimeError("ALGORITHM must be HS256, HS384 or HS512")
    if len(SECRET_KEY.encode()) < required:
        raise RuntimeError(f"Set SECRET_KEY to at least {required} random bytes")


def create_access_token(data: dict) -> str:
    validate_jwt_config()
    expiry = datetime.now(UTC) + timedelta(hours=24)
    return jwt.encode({**data, "exp": expiry}, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    validate_jwt_config()
    try:
        claims = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            options={"require": ["exp", "user_id", "email"]},
        )
    except (jwt.InvalidTokenError, TypeError, ValueError, OverflowError):
        return None
    if type(claims["user_id"]) is not int or not 0 < claims["user_id"] <= 2**31 - 1:
        return None
    if not isinstance(claims["email"], str) or type(claims["exp"]) is not int:
        return None
    return claims
