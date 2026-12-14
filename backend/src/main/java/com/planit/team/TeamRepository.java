package com.planit.team;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface TeamRepository extends JpaRepository<Team, Long> {

	Optional<Team> findByInviteCode(String inviteCode);

	boolean existsByInviteCode(String inviteCode);
}
