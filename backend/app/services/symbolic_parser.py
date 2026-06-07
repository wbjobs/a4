from typing import List, Dict, Optional, Tuple, Set, Any
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor

from ..config import settings


class SymbolicParserService:
    def __init__(self):
        self.allowed_functions = set(settings.ALLOWED_FUNCTIONS)
        self.allowed_variables = set(settings.ALLOWED_VARIABLES)

        self.sympy_functions = {
            "sin": sp.sin,
            "cos": sp.cos,
            "tan": sp.tan,
            "exp": sp.exp,
            "log": sp.log,
            "sqrt": sp.sqrt,
            "abs": sp.Abs,
            "sinh": sp.sinh,
            "cosh": sp.cosh,
            "tanh": sp.tanh,
            "asin": sp.asin,
            "acos": sp.acos,
            "atan": sp.atan,
            "floor": sp.floor,
            "ceil": sp.ceiling,
            "sign": sp.sign,
            "max": sp.Max,
            "min": sp.Min,
        }

        self.constants = {
            "pi": sp.pi,
            "E": sp.E,
            "e": sp.E,
        }

    def _get_local_dict(self, variables: List[str]) -> Dict[str, Any]:
        local_dict: Dict[str, Any] = {}

        for var in variables:
            if var in self.allowed_variables:
                local_dict[var] = sp.Symbol(var)

        local_dict.update(self.sympy_functions)
        local_dict.update(self.constants)

        return local_dict

    def _get_transformations(self):
        return standard_transformations + (
            implicit_multiplication_application,
            convert_xor,
        )

    def validate_expression(
        self,
        expression: str,
        variables: Optional[List[str]] = None,
        allowed_functions: Optional[List[str]] = None
    ) -> Tuple[bool, List[str], Optional[sp.Expr], Dict[str, bool]]:
        errors: List[str] = []
        variable_usages: Dict[str, bool] = {}

        if variables is None:
            variables = settings.ALLOWED_VARIABLES

        if allowed_functions is None:
            allowed_funcs = self.allowed_functions
        else:
            allowed_funcs = set(allowed_functions) & self.allowed_functions

        for var in variables:
            variable_usages[var] = False

        if len(expression) > settings.MAX_EXPRESSION_LENGTH:
            errors.append(
                f"Expression too long: {len(expression)} characters (max {settings.MAX_EXPRESSION_LENGTH})"
            )
            return False, errors, None, variable_usages

        try:
            local_dict = self._get_local_dict(variables)
            transformations = self._get_transformations()

            parsed = parse_expr(
                expression,
                local_dict=local_dict,
                transformations=transformations,
                evaluate=False
            )

        except SyntaxError as e:
            errors.append(f"Syntax error: {str(e)}")
            return False, errors, None, variable_usages
        except (sp.SympifyError, NameError) as e:
            errors.append(f"Parsing error: {str(e)}")
            return False, errors, None, variable_usages
        except Exception as e:
            errors.append(f"Unexpected parsing error: {str(e)}")
            return False, errors, None, variable_usages

        try:
            free_symbols: Set[sp.Symbol] = parsed.free_symbols

            for sym in free_symbols:
                sym_name = str(sym)
                if sym_name in variable_usages:
                    variable_usages[sym_name] = True
                elif sym_name not in self.constants and sym_name not in allowed_funcs:
                    errors.append(f"Invalid symbol: '{sym_name}'. Allowed: {', '.join(variables)}")

            for func in parsed.atoms(sp.Function):
                func_name = str(func.func)
                if func_name not in allowed_funcs and func_name not in self.sympy_functions:
                    errors.append(f"Invalid function: '{func_name}'. Allowed: {', '.join(sorted(allowed_funcs))}")

        except Exception as e:
            errors.append(f"Validation error: {str(e)}")
            return False, errors, None, variable_usages

        if errors:
            return False, errors, None, variable_usages

        try:
            simplified = sp.simplify(parsed)
            return True, [], simplified, variable_usages
        except Exception as e:
            errors.append(f"Simplification warning: {str(e)}")
            return True, errors, parsed, variable_usages

    def parse_to_ast(self, expr: sp.Expr) -> Dict[str, Any]:
        def _to_ast(e: Any) -> Any:
            if isinstance(e, sp.Symbol):
                return {"type": "symbol", "name": str(e)}
            elif isinstance(e, sp.Integer):
                return {"type": "number", "value": int(e)}
            elif isinstance(e, sp.Float):
                return {"type": "number", "value": float(e)}
            elif isinstance(e, sp.Rational):
                return {"type": "number", "value": float(e)}
            elif isinstance(e, sp.Pi):
                return {"type": "constant", "name": "pi", "value": float(sp.pi)}
            elif isinstance(e, sp.Exp1):
                return {"type": "constant", "name": "E", "value": float(sp.E)}
            elif isinstance(e, sp.Add):
                return {
                    "type": "operator",
                    "op": "+",
                    "args": [_to_ast(arg) for arg in e.args]
                }
            elif isinstance(e, sp.Mul):
                return {
                    "type": "operator",
                    "op": "*",
                    "args": [_to_ast(arg) for arg in e.args]
                }
            elif isinstance(e, sp.Pow):
                return {
                    "type": "operator",
                    "op": "^",
                    "args": [_to_ast(arg) for arg in e.args]
                }
            elif isinstance(e, sp.Function):
                return {
                    "type": "function",
                    "name": str(e.func),
                    "args": [_to_ast(arg) for arg in e.args]
                }
            else:
                return {"type": "unknown", "value": str(e)}

        return _to_ast(expr)

    def to_latex(self, expr: sp.Expr) -> str:
        return sp.latex(expr)

    def evaluate_at_point(
        self,
        expr: sp.Expr,
        point: Dict[str, float],
        variables: List[str]
    ) -> Optional[float]:
        try:
            subs_dict = {}
            for var in variables:
                if var in point:
                    subs_dict[sp.Symbol(var)] = point[var]

            result = expr.subs(subs_dict).evalf()
            return float(result)
        except Exception:
            return None


symbolic_parser = SymbolicParserService()
