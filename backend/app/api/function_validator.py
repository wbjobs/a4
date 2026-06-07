from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..schemas import schemas
from ..services.symbolic_parser import symbolic_parser
from ..repositories.repositories import ValidationLogRepository

router = APIRouter()


@router.post("/validate-function", response_model=schemas.FunctionValidateResponse)
async def validate_function(
    request: schemas.FunctionValidateRequest,
    db: AsyncSession = Depends(get_db)
):
    valid, errors, parsed_expr, variable_usages = symbolic_parser.validate_expression(
        expression=request.expression,
        variables=request.variables,
        allowed_functions=request.allowedFunctions
    )

    parsed_expression = None
    simplified_expression = None

    if valid and parsed_expr is not None:
        parsed_expression = str(parsed_expr)
        try:
            from sympy import simplify
            simplified_expression = str(simplify(parsed_expr))
        except Exception:
            simplified_expression = parsed_expression

    log_repo = ValidationLogRepository(db)
    await log_repo.log_validation(
        expression=request.expression,
        is_valid=valid,
        errors=errors,
        metadata={
            "variables": request.variables,
            "allowed_functions": request.allowedFunctions,
            "variable_usages": variable_usages,
        }
    )

    return schemas.FunctionValidateResponse(
        valid=valid,
        errors=errors,
        parsedExpression=parsed_expression,
        variableUsages=variable_usages,
        simplifiedExpression=simplified_expression
    )


@router.post("/parse-function", response_model=schemas.FunctionParseResponse)
async def parse_function(
    request: schemas.FunctionParseRequest
):
    valid, errors, parsed_expr, variable_usages = symbolic_parser.validate_expression(
        expression=request.expression,
        variables=request.variables,
    )

    if not valid or parsed_expr is None:
        return schemas.FunctionParseResponse(
            expression=request.expression,
            variables=request.variables,
            ast={},
            latex=None,
            is_valid=False,
            errors=errors
        )

    ast = symbolic_parser.parse_to_ast(parsed_expr)
    latex = symbolic_parser.to_latex(parsed_expr)

    return schemas.FunctionParseResponse(
        expression=request.expression,
        variables=request.variables,
        ast=ast,
        latex=latex,
        is_valid=True,
        errors=[]
    )


@router.get("/allowed-functions")
async def get_allowed_functions() -> List[str]:
    from ..config import settings
    return settings.ALLOWED_FUNCTIONS
