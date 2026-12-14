-- 개인 일정 하나를 여러 그룹에 공유하는 연결 테이블. 일정을 복사하지 않고 (일정, 그룹) 쌍만 저장한다.
-- 공유를 받은 그룹의 팀원은 team_members로 확인해서 일정을 읽기 전용으로 보여 준다.
create table event_shares (
    event_id   bigint not null references events (id),
    team_id    bigint not null references teams (id),
    created_at timestamp with time zone not null,
    primary key (event_id, team_id)
);

create index idx_event_shares_team on event_shares (team_id);
