var app = angular.module('app', []);

// 1. Module Performance Configuration
app.config(['$compileProvider', '$httpProvider', function($compileProvider, $httpProvider) {
	$compileProvider.debugInfoEnabled(false);
	$compileProvider.commentDirectivesEnabled(false);
	$compileProvider.cssClassDirectivesEnabled(false);
	$httpProvider.useApplyAsync(true);
}]);

// 2. Directive with Strict DI & Listener Teardown
app.directive('stickyNote', ['socket', function(socket) {
	var linker = function(scope, element, attrs) {
		element.draggable({
			stop: function(event, ui) {
				socket.emit('moveNote', {
					id: scope.note.id,
					x: ui.position.left,
					y: ui.position.top
				});
			}
		});

		var unbindMove = socket.on('onNoteMoved', function(data) {
			// Update if the same note
			if (data.id == scope.note.id) {
				element.animate({
					left: data.x,
					top: data.y
				});
			}
		});

		scope.$on('$destroy', function() {
			if (unbindMove) unbindMove();
		});

		// DOM initiation
		element.css('left', (scope.note.x || 10) + 'px');
		element.css('top', (scope.note.y || 60) + 'px');
		element.hide().fadeIn();
	};

	var controller = ['$scope', function($scope) {
		// Incoming
		var unbindUpdate = socket.on('onNoteUpdated', function(data) {
			// Update if the same note
			if (data.id == $scope.note.id) {
				$scope.note.title = data.title;
				$scope.note.body = data.body;
			}				
		});

		$scope.$on('$destroy', function() {
			if (unbindUpdate) unbindUpdate();
		});

		// Outgoing
		$scope.updateNote = function(note) {
			socket.emit('updateNote', note);
		};

		$scope.deleteNote = function(id) {
			$scope.ondelete({
				id: id
			});
		};
	}];

	return {
		restrict: 'A',
		link: linker,
		controller: controller,
		scope: {
			note: '=',
			ondelete: '&'
		}
	};
}]);

// 3. Socket Factory with $evalAsync & Listener Cleanup Handle
app.factory('socket', ['$rootScope', function($rootScope) {
	var socket = io.connect();
	return {
		on: function(eventName, callback) {
			var listener = function() {
				var args = arguments;
				if ($rootScope.$$phase) {
					callback.apply(socket, args);
				} else {
					$rootScope.$evalAsync(function() {
						callback.apply(socket, args);
					});
				}
			};
			socket.on(eventName, listener);

			// Return unbinder for teardown
			return function() {
				socket.off(eventName, listener);
			};
		},
		emit: function(eventName, data, callback) {
			socket.emit(eventName, data, function() {
				var args = arguments;
				if ($rootScope.$$phase) {
					if (callback) {
						callback.apply(socket, args);
					}
				} else {
					$rootScope.$evalAsync(function() {
						if (callback) {
							callback.apply(socket, args);
						}
					});
				}
			});
		}
	};
}]);

// 4. Controller with Strict DI & Listener Teardown
app.controller('MainCtrl', ['$scope', 'socket', function($scope, socket) {
	$scope.notes = [];

	// Incoming
	var unbindAll = socket.on('allNotes', function(data) {
		$scope.notes = data;
	});

	var unbindCreated = socket.on('onNoteCreated', function(data) {
		$scope.notes.push(data);
	});

	var unbindDeleted = socket.on('onNoteDeleted', function(data) {
		$scope.handleDeletedNoted(data.id);
	});

	$scope.$on('$destroy', function() {
		if (unbindAll) unbindAll();
		if (unbindCreated) unbindCreated();
		if (unbindDeleted) unbindDeleted();
	});

	// Outgoing
	$scope.createNote = function() {
		var offset = ($scope.notes.length * 15) % 150;
		var note = {
			id: new Date().getTime(),
			title: 'New Note',
			body: 'Pending',
			x: 10 + offset,
			y: 60 + offset
		};

		$scope.notes.push(note);
		socket.emit('createNote', note);
	};

	$scope.updateNote = function(note) {
		socket.emit('updateNote', note);
	};

	$scope.deleteNote = function(id) {
		$scope.handleDeletedNoted(id);

		socket.emit('deleteNote', {id: id});
	};

	$scope.handleDeletedNoted = function(id) {
		var oldNotes = $scope.notes,
			newNotes = [];

		angular.forEach(oldNotes, function(note) {
			if (note.id !== id) newNotes.push(note);
		});

		$scope.notes = newNotes;
	};
}]);