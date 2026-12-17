# Python Lambda container with OR-Tools. Build for the architecture you record in docs.
FROM public.ecr.aws/lambda/python:3.12
COPY backend/requirements.txt ${LAMBDA_TASK_ROOT}/
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt
COPY backend/shaadios ${LAMBDA_TASK_ROOT}/shaadios
# Fail the build if the native solver cannot load inside the target image.
RUN python -c "from ortools.sat.python import cp_model; print('ortools ok')"
CMD ["shaadios.api.lambda_handler"]
