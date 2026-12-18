"""Grant, inspect or revoke one Cognito user's membership on one deployed wedding.

Run with an operator's AWS credentials. The event Lambda has read-only membership access.
"""

import argparse
import re
from uuid import UUID

import boto3
from botocore.exceptions import BotoCoreError, ClientError


def manage(session, stack: str, event_id: str, subject: str, role: str | None, revoke: bool) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", event_id):
        raise ValueError("Invalid wedding ID.")
    if role not in (None, "organizer", "viewer", "usher"):
        raise ValueError("Invalid role.")
    subject = str(UUID(subject))
    info = session.client("cloudformation").describe_stacks(StackName=stack)["Stacks"][0]
    outputs = {entry["OutputKey"]: entry["OutputValue"] for entry in info["Outputs"]}
    table = outputs["AccessTableName"]
    ddb = session.client("dynamodb")
    key = {"eventId": {"S": event_id}, "subject": {"S": subject}}
    if revoke:
        # A disabled/deleted user must still be revocable.
        ddb.delete_item(TableName=table, Key=key)
        return "Membership revoked."
    if not role:
        result = ddb.get_item(TableName=table, Key=key, ConsistentRead=True)
        return result.get("Item", {}).get("role", {}).get("S", "No membership.")
    user = session.client("cognito-idp").admin_get_user(UserPoolId=outputs["UserPoolId"], Username=subject)
    attrs = {entry["Name"]: entry["Value"] for entry in user["UserAttributes"]}
    if attrs.get("sub") != subject or not user.get("Enabled"):
        raise ValueError("User is disabled or the Cognito subject does not match.")
    # Prevent an accidentally misspelled wedding ID from becoming a future grant.
    ddb.transact_write_items(TransactItems=[
        {"ConditionCheck": {
            "TableName": outputs["TableName"],
            "Key": {"pk": {"S": f"EVENT#{event_id}"}, "sk": {"S": "STATE"}},
            "ConditionExpression": "attribute_exists(pk)",
        }},
        {"Put": {"TableName": table, "Item": {**key, "role": {"S": role}}}},
    ])
    return f"Membership set to {role}."


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--region", default="ap-south-1")
    p.add_argument("--stack", required=True)
    p.add_argument("--event", required=True)
    p.add_argument("--subject", required=True, help="Cognito sub UUID from the selected pool.")
    command = p.add_mutually_exclusive_group(required=True)
    command.add_argument("--role", choices=["organizer", "viewer", "usher"])
    command.add_argument("--revoke", action="store_true")
    command.add_argument("--inspect", action="store_true")
    args = p.parse_args()
    try:
        print(manage(boto3.Session(region_name=args.region), args.stack, args.event,
                     args.subject, args.role, args.revoke))
    except (ValueError, KeyError) as exc:
        p.error(f"Check the stack, event and user. {exc}")
    except (ClientError, BotoCoreError) as exc:
        code = exc.response["Error"]["Code"] if isinstance(exc, ClientError) else type(exc).__name__
        p.error(f"AWS request failed ({code}). Check permissions, region, user and wedding ID.")


if __name__ == "__main__":
    main()
