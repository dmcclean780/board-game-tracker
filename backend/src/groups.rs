//! Groups: an owner gathers Friends so every member sees the Group's Sessions. See docs/specs/groups.md.
use crate::auth::{AppState, AuthUser};
use crate::friends::Friend;
use axum::{extract::{Path, State}, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use sqlx::{types::Json as Db, FromRow, PgPool};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Serialize, FromRow, ToSchema)]
pub struct Group {
    pub id: Uuid,
    pub name: String,
    pub owner_id: Uuid,
    /// Everyone in the Group, the owner included, A to Z.
    #[schema(value_type = Vec<Friend>)]
    pub members: Db<Vec<Friend>>,
}

#[derive(Deserialize, ToSchema)]
pub struct GroupName {
    /// 1 to 50 characters once trimmed.
    pub name: String,
}

#[derive(Deserialize, ToSchema)]
pub struct AddMember {
    pub user_id: Uuid,
}

type Fail = (StatusCode, String);

fn fail(_: sqlx::Error) -> Fail {
    (StatusCode::INTERNAL_SERVER_ERROR, String::new())
}

fn bad(m: &str) -> Fail {
    (StatusCode::UNPROCESSABLE_ENTITY, m.to_owned())
}

fn status(s: StatusCode) -> Fail {
    (s, String::new())
}

/// The name as stored: trimmed, 1 to 50 characters.
fn parse_name(b: GroupName) -> Result<String, Fail> {
    let name = b.name.trim();
    match name.chars().count() {
        1..=50 => Ok(name.to_owned()),
        _ => Err(bad("A group name needs 1 to 50 characters.")),
    }
}

/// The Groups `user` is in; just `only` when given.
async fn groups_of(db: &PgPool, user: Uuid, only: Option<Uuid>) -> Result<Vec<Group>, sqlx::Error> {
    sqlx::query_as(
        "SELECT g.id, g.name, g.owner_id,
                json_agg(json_build_object('id', u.id, 'display_name', u.display_name) ORDER BY lower(u.display_name), u.id) AS members
         FROM groups g JOIN group_members m ON m.group_id = g.id JOIN users u ON u.id = m.user_id
         WHERE g.id IN (SELECT group_id FROM group_members WHERE user_id = $1) AND ($2::uuid IS NULL OR g.id = $2)
         GROUP BY g.id ORDER BY lower(g.name), g.id",
    )
    .bind(user)
    .bind(only)
    .fetch_all(db)
    .await
}

/// The Group's owner, if `user` is in it; a Group the User is not in does not exist for them.
async fn owner_for(db: &PgPool, group: Uuid, user: Uuid) -> Result<Uuid, Fail> {
    sqlx::query_scalar("SELECT g.owner_id FROM groups g JOIN group_members m ON m.group_id = g.id WHERE g.id = $1 AND m.user_id = $2")
        .bind(group)
        .bind(user)
        .fetch_optional(db)
        .await
        .map_err(fail)?
        .ok_or(status(StatusCode::NOT_FOUND))
}

/// Ok if `user` owns the Group; 404 if they are not in it, 403 if they are only a member.
async fn require_owner(db: &PgPool, group: Uuid, user: Uuid) -> Result<(), Fail> {
    match owner_for(db, group, user).await? {
        o if o == user => Ok(()),
        _ => Err(status(StatusCode::FORBIDDEN)),
    }
}

pub(crate) async fn one(db: &PgPool, group: Uuid, user: Uuid) -> Result<Group, Fail> {
    groups_of(db, user, Some(group)).await.map_err(fail)?.pop().ok_or(status(StatusCode::NOT_FOUND))
}

/// The Groups the signed-in User is in, A to Z.
#[utoipa::path(get, path = "/groups", responses((status = 200, body = Vec<Group>), (status = 401)))]
pub async fn list_groups(State(s): State<AppState>, u: AuthUser) -> Result<Json<Vec<Group>>, StatusCode> {
    groups_of(&s.db, u.id, None).await.map(Json).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

/// One Group; 404 unless the signed-in User is in it.
#[utoipa::path(get, path = "/groups/{id}", responses((status = 200, body = Group), (status = 401), (status = 404)))]
pub async fn get_group(State(s): State<AppState>, u: AuthUser, Path(id): Path<Uuid>) -> Result<Json<Group>, Fail> {
    one(&s.db, id, u.id).await.map(Json)
}

/// Start a Group owned by, and holding only, the signed-in User.
#[utoipa::path(post, path = "/groups", request_body = GroupName, responses((status = 201, body = Group), (status = 401), (status = 422)))]
pub async fn create_group(State(s): State<AppState>, u: AuthUser, Json(b): Json<GroupName>) -> Result<(StatusCode, Json<Group>), Fail> {
    let name = parse_name(b)?;
    let id: Uuid = sqlx::query_scalar(
        "WITH g AS (INSERT INTO groups (owner_id, name) VALUES ($1, $2) RETURNING id)
         INSERT INTO group_members (group_id, user_id) SELECT id, $1 FROM g RETURNING group_id",
    )
    .bind(u.id)
    .bind(name)
    .fetch_one(&s.db)
    .await
    .map_err(fail)?;
    Ok((StatusCode::CREATED, Json(one(&s.db, id, u.id).await?)))
}

/// Rename a Group; owner only.
#[utoipa::path(patch, path = "/groups/{id}", request_body = GroupName, responses((status = 200, body = Group), (status = 401), (status = 403), (status = 404), (status = 422)))]
pub async fn rename_group(State(s): State<AppState>, u: AuthUser, Path(id): Path<Uuid>, Json(b): Json<GroupName>) -> Result<Json<Group>, Fail> {
    require_owner(&s.db, id, u.id).await?;
    let name = parse_name(b)?;
    sqlx::query("UPDATE groups SET name = $2 WHERE id = $1").bind(id).bind(name).execute(&s.db).await.map_err(fail)?;
    one(&s.db, id, u.id).await.map(Json)
}

/// Delete a Group; owner only. Its Sessions stay with whoever recorded them.
#[utoipa::path(delete, path = "/groups/{id}", responses((status = 204), (status = 401), (status = 403), (status = 404)))]
pub async fn delete_group(State(s): State<AppState>, u: AuthUser, Path(id): Path<Uuid>) -> Result<StatusCode, Fail> {
    require_owner(&s.db, id, u.id).await?;
    sqlx::query("DELETE FROM groups WHERE id = $1").bind(id).execute(&s.db).await.map_err(fail)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Add one of the owner's Friends to the Group; owner only. No acceptance step (as with Friends).
#[utoipa::path(post, path = "/groups/{id}/members", request_body = AddMember, responses((status = 201, body = Friend), (status = 401), (status = 403), (status = 404), (status = 422)))]
pub async fn add_member(State(s): State<AppState>, u: AuthUser, Path(id): Path<Uuid>, Json(b): Json<AddMember>) -> Result<(StatusCode, Json<Friend>), Fail> {
    require_owner(&s.db, id, u.id).await?;
    let friend: Friend = sqlx::query_as(
        "SELECT o.id, o.display_name FROM friendships f JOIN users o ON o.id = $2
         WHERE f.user_a = LEAST($1::uuid, $2::uuid) AND f.user_b = GREATEST($1::uuid, $2::uuid)",
    )
    .bind(u.id)
    .bind(b.user_id)
    .fetch_optional(&s.db)
    .await
    .map_err(fail)?
    .ok_or_else(|| bad("Only your friends can be added."))?;
    let added = sqlx::query("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING")
        .bind(id)
        .bind(friend.id)
        .execute(&s.db)
        .await
        .map_err(fail)?;
    if added.rows_affected() == 0 {
        return Err(bad(&format!("{} is already in the group.", friend.display_name)));
    }
    Ok((StatusCode::CREATED, Json(friend)))
}

/// Remove a member (owner only) or leave (any member, about themselves). The owner always stays.
#[utoipa::path(delete, path = "/groups/{id}/members/{user_id}", responses((status = 204), (status = 401), (status = 403), (status = 404), (status = 422)))]
pub async fn remove_member(State(s): State<AppState>, u: AuthUser, Path((id, user)): Path<(Uuid, Uuid)>) -> Result<StatusCode, Fail> {
    let owner = owner_for(&s.db, id, u.id).await?;
    if u.id != owner && u.id != user {
        return Err(status(StatusCode::FORBIDDEN));
    }
    if user == owner {
        return Err(bad("The owner cannot leave the group; delete it instead."));
    }
    let r = sqlx::query("DELETE FROM group_members WHERE group_id = $1 AND user_id = $2").bind(id).bind(user).execute(&s.db).await.map_err(fail)?;
    Ok(if r.rows_affected() == 1 { StatusCode::NO_CONTENT } else { StatusCode::NOT_FOUND })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_trimmed_and_counted_in_characters() {
        let p = |n: &str| parse_name(GroupName { name: n.into() });
        assert_eq!(p("  Tuesday ").unwrap(), "Tuesday");
        assert!(p(" ").is_err());
        assert!(p(&"é".repeat(50)).is_ok());
        assert!(p(&"é".repeat(51)).is_err());
    }
}
